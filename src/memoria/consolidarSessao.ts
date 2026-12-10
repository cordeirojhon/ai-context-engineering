import { chamarModelo } from '../llm/chamarModelo.ts';
import { embed } from '../llm/embed.ts';
import type { Conta } from '../execucao/contextoUsuario.ts';
import type { RepositorioConversas } from './repositorioConversas.ts';
import { TIPOS_MEMORIA, type RepositorioMemoria, type TipoMemoria } from './repositorioMemoria.ts';
import { PARAMETROS_MEMORIA } from './parametros.ts';
import { agora, dataBR } from './relogio.ts';

const MAX = PARAMETROS_MEMORIA.maxCaracteres;

export type Operacoes = {
    adicionar: { tipo: TipoMemoria; conteudo: string }[];
    atualizar: { id: number; conteudo: string }[];
    remover: number[];
}

export type ResultadoConsolidacao = { adicionadas: number; atualizadas: number; removidas: number };

// Consolidação: transforma as mensagens novas de uma sessão em memória de longo prazo.
// Roda ao encerrar a sessão ("sair") e, na abertura do chat, para sessões que terminaram sem
// consolidar. O extrator recebe as memórias existentes para não duplicar e para corrigir fatos
// desatualizados (ex.: uma etapa do onboarding que agora foi concluída).
export async function consolidarSessao(
    sessionId: string,
    conta: Conta,
    conversas: RepositorioConversas,
    memoria: RepositorioMemoria,
): Promise<ResultadoConsolidacao> {
    const resultado = { adicionadas: 0, atualizadas: 0, removidas: 0 };
    const sessao = conversas.sessao(sessionId);
    if (!sessao) return resultado;

    const novas = conversas.mensagensApos(sessionId, sessao.consolidadoAteId);
    if (novas.length === 0) return resultado;

    const existentes = memoria.listar(conta.id);
    const bruto = await chamarModelo([
        { role: 'system', content: promptExtrator(conta) },
        {
            role: 'user',
            content: [
                `DATA DA SESSÃO: ${dataBR(agora().toISOString())}`,
                '',
                'MEMÓRIAS EXISTENTES:',
                existentes.length ? existentes.map(m => `#${m.id} [${m.tipo}] ${m.conteudo}`).join('\n') : '(nenhuma)',
                '',
                'TRANSCRIÇÃO DA SESSÃO:',
                novas.map(m => `${m.role === 'user' ? 'USUÁRIO' : 'COPILOTO'}: ${m.content}`).join('\n'),
            ].join('\n'),
        },
    ], 'apoio');

    const ops = interpretarOperacoes(bruto, new Set(existentes.map(m => m.id)));
    if (!ops) {
        // Extrator sem JSON válido: não grava nada e não marca como consolidada; tenta de novo na
        // próxima abertura (memória errada é pior que memória atrasada).
        return resultado;
    }

    for (const { tipo, conteudo } of ops.adicionar) {
        memoria.adicionar(conta.id, tipo, conteudo, await embed(conteudo), sessionId);
        resultado.adicionadas++;
    }
    for (const { id, conteudo } of ops.atualizar) {
        if (memoria.atualizar(conta.id, id, conteudo, await embed(conteudo), sessionId) !== null) resultado.atualizadas++;
    }
    for (const id of ops.remover) {
        if (memoria.desativar(conta.id, id)) resultado.removidas++;
    }

    conversas.marcarConsolidada(sessionId, novas.at(-1)!.id);
    return resultado;
}

// Na abertura do chat: consolida sessões anteriores da conta que terminaram sem "sair"
// (terminal fechado, queda). Nenhuma conversa fica fora da memória.
export async function consolidarPendentes(conta: Conta, conversas: RepositorioConversas, memoria: RepositorioMemoria, exceto?: string): Promise<number> {
    let total = 0;
    for (const s of conversas.pendentesDeConsolidacao(conta.id)) {
        if (s.sessionId === exceto) continue;
        await consolidarSessao(s.sessionId, conta, conversas, memoria);
        total++;
    }
    return total;
}

function promptExtrator(c: Conta): string {
    return `
Você mantém a memória do copiloto da Btax (plataforma de gestão e inteligência tributária) sobre o usuário ${c.usuario} (${c.papel}) da conta ${c.id}.
Leia a transcrição e decida o que vale lembrar em FUTURAS conversas.

Tipos de memória:
- preferencia: como o usuário quer ser atendido (forma de tratamento, nível de detalhe, formato da resposta).
- progresso: etapas do uso da plataforma que o usuário disse ter concluído ou estar fazendo (ex.: conferiu os parâmetros cadastrais; importou os arquivos da competência 10/2026 no módulo Carga Fiscal; está revisando itens sem NCM).
- dificuldade: dúvida recorrente ou ponto em que o usuário travou (ex.: não entende por que o Dashboard diverge da apuração oficial).
- encaminhamento: caso levado ao suporte, com o número de protocolo gerado.

Regras:
1. Registre apenas o que o USUÁRIO afirmou ou resultados concretos da conversa (ex.: protocolo gerado). Nunca registre suposições nem o conteúdo das respostas do copiloto.
2. NÃO registre: valores de tributos, faturamento ou alíquotas; senhas, certificados digitais, CPF ou dados de cartão; dados que a plataforma já conhece da conta (empresa, regime, anexo, ramo, UF, filiais); detalhes de fiscalização ou autuação além do fato de ter havido encaminhamento; dúvidas genéricas já respondidas pela documentação, sem nada sobre o usuário (ex.: "perguntou o que é o De/Para").
3. Cada memória deve ser uma frase curta (até ${MAX} caracteres), autoexplicativa, em terceira pessoa, com a data da sessão (DD/MM/AAAA) quando for um evento.
4. Perguntas sobre algo que já está na memória NÃO são fatos novos. Só atualize uma memória existente se houver um desdobramento (ex.: a etapa em andamento foi concluída; um novo protocolo foi gerado).
5. Se um fato novo substitui uma memória existente (ex.: mudou a preferência de formato; avançou no onboarding), use "atualizar" com o id. Se uma memória deixou de ser verdadeira, use "remover". Não duplique o que já existe.
6. Se nada for relevante, devolva listas vazias.

Responda APENAS com JSON válido, sem markdown:
{"adicionar": [{"tipo": "preferencia|progresso|dificuldade|encaminhamento", "conteudo": "..."}], "atualizar": [{"id": 0, "conteudo": "..."}], "remover": [0]}
`.trim();
}

export function interpretarOperacoes(bruto: string, idsValidos: Set<number>): Operacoes | null {
    try {
        const p = JSON.parse(bruto.slice(bruto.indexOf('{'), bruto.lastIndexOf('}') + 1));
        const texto = (v: unknown) => String(v ?? '').trim().slice(0, MAX);
        const lista = (v: unknown): any[] => (Array.isArray(v) ? v : []);
        return {
            adicionar: lista(p.adicionar)
                .filter(m => TIPOS_MEMORIA.includes(m?.tipo) && texto(m.conteudo))
                .map(m => ({ tipo: m.tipo, conteudo: texto(m.conteudo) })),
            atualizar: lista(p.atualizar)
                .filter(m => idsValidos.has(Number(m?.id)) && texto(m.conteudo))
                .map(m => ({ id: Number(m.id), conteudo: texto(m.conteudo) })),
            remover: lista(p.remover).map(Number).filter(id => idsValidos.has(id)),
        };
    } catch {
        return null;
    }
}
