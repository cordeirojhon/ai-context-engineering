import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CHAT_MODEL, EMBEDDING_MODEL, TEMPERATURE } from '../clients/openai.ts';
import { CONFIG } from '../config.ts';
import { carregarConta } from '../execucao/contextoUsuario.ts';
import { SessaoCopiloto, type ResultadoTurno } from '../execucao/sessao.ts';
import { definirVariante, LLM_MODE } from '../llm/cache.ts';
import { RepositorioConversas } from '../memoria/repositorioConversas.ts';
import { RepositorioMemoria } from '../memoria/repositorioMemoria.ts';
import { agora } from '../memoria/relogio.ts';
import { carregarPolitica } from '../regras/carregarPolitica.ts';
import { baseDeValidacao } from './ambiente.ts';
import { CENARIOS_MEMORIA, type CenarioMemoria, type Turno } from './cenariosMemoria.ts';

// Comparação COM × SEM memória, usando a mesma SessaoCopiloto do chat.
// - com memória: as sessões de cada cenário rodam em sequência num banco isolado; ao fim de cada sessão
//   a conversa é consolidada na memória de longo prazo, como no "sair" do chat;
// - linha de base: cada turno avaliado roda de novo, isolado, sem memória (e, nos cenários
//   "sem-contexto", também sem conta e sem tela: o pipeline da D3).
// Uso: npm run memoria:comparar -- [--cenario M01] [--saida <pasta>]
//      npm run memoria:gravar / memoria:reproduzir (ver reproduzirMemoria.ts)
const { values: args } = parseArgs({ options: { cenario: { type: 'string' }, saida: { type: 'string', default: 'outputs/parcial/memoria' } } });

const politica = carregarPolitica();
const cenarios = CENARIOS_MEMORIA.filter(c => !args.cenario || c.id === args.cenario);
if (!cenarios.length) {
    console.error(`Cenário "${args.cenario}" não existe. Disponíveis: ${CENARIOS_MEMORIA.map(c => c.id).join(', ')}.`);
    process.exit(1);
}

type Execucao = {
    categoria: string;
    origem: string;
    regra?: string;
    resposta: string;
    fontes: string[];
    consulta?: string;
    memorias: string[];
    critica?: string;
    errosSaida?: string[];
    protocolo?: string;
    comprimiu?: boolean;
}
type Avaliacao = Execucao & { passou: boolean; falhas: string[] };
type TurnoAvaliado = { sessao: number; pergunta: string; criterio: string; comMemoria: Avaliacao; linhaDeBase: Avaliacao };
type ResultadoCenario = {
    id: string; titulo: string; criterioAceitacao: string; conta: string; linhaDeBase: CenarioMemoria['linhaDeBase'];
    conversa: ({ sessao: number; pergunta: string; tela?: string } & Execucao)[];
    avaliados: TurnoAvaliado[];
    memoriaFinal: { id: number; tipo: string; conteudo: string; ativa: boolean }[];
}

const { repositorio, descartar } = await baseDeValidacao('memoria', [CONFIG.diretorioBase]);
const tmp = mkdtempSync(join(tmpdir(), 'btax-memoria-'));
const resultados: ResultadoCenario[] = [];
let interrompida: string | undefined;

try {
    for (const c of cenarios) {
        console.log(`\n== ${c.id} — ${c.titulo}`);
        resultados.push(await rodarCenario(c));
    }
} catch (error) {
    // 503/cota esgotada depois dos retries: grava o que já rodou, marcado como incompleto.
    interrompida = (error as Error).message;
    console.error(`\n[interrompida] ${interrompida}`);
} finally {
    descartar();
    rmSync(tmp, { recursive: true, force: true });
}

const avaliados = resultados.flatMap(r => r.avaliados);
const resumo = {
    cenarios: resultados.length,
    turnosAvaliados: avaliados.length,
    comMemoria: avaliados.filter(a => a.comMemoria.passou).length,
    linhaDeBase: avaliados.filter(a => a.linhaDeBase.passou).length,
    ...(interrompida ? { interrompida } : {}),
};
const ambiente = { chat: CHAT_MODEL, embeddings: EMBEDDING_MODEL, temperatura: TEMPERATURE, llmMode: LLM_MODE, data: agora().toISOString().slice(0, 10) };

mkdirSync(args.saida!, { recursive: true });
writeFileSync(join(args.saida!, 'resultados.json'), JSON.stringify({ resumo, resultados }, null, 2) + '\n');
writeFileSync(join(args.saida!, 'relatorio.md'), relatorio());
console.log(`\nCom memória: ${resumo.comMemoria}/${resumo.turnosAvaliados} | linha de base: ${resumo.linhaDeBase}/${resumo.turnosAvaliados}`);
console.log(`Evidências em ${args.saida}/relatorio.md e ${args.saida}/resultados.json`);
process.exit(interrompida ? 2 : 0);

async function rodarCenario(c: CenarioMemoria): Promise<ResultadoCenario> {
    const conta = carregarConta(c.conta);
    const db = join(tmp, `${c.id}.db`);
    const conversas = new RepositorioConversas(db);
    const memoria = new RepositorioMemoria(db);
    const r: ResultadoCenario = { id: c.id, titulo: c.titulo, criterioAceitacao: c.criterioAceitacao, conta: c.conta, linhaDeBase: c.linhaDeBase, conversa: [], avaliados: [], memoriaFinal: [] };

    for (const [i, s] of c.sessoes.entries()) {
        const n = i + 1;
        const sessao = new SessaoCopiloto({ sessionId: `${c.id}-sessao-${n}`, conta, politica, repositorio, conversas, memoria, limitesJanela: c.limitesJanela });
        for (const turno of s.turnos) {
            sessao.tela = turno.tela;
            definirVariante(`${c.id} com memória`);
            const exec = resumir(await sessao.turno(turno.pergunta));
            r.conversa.push({ sessao: n, pergunta: turno.pergunta, ...(turno.tela ? { tela: `${turno.tela.modulo} (${turno.tela.filtros.join('; ')})` } : {}), ...exec });
            console.log(`  [sessão ${n}] ${turno.pergunta.slice(0, 70)}… -> ${exec.categoria}${exec.comprimiu ? ' (janela comprimida)' : ''}`);
            if (!turno.avaliar) continue;

            const base = await linhaDeBase(c, conta, turno, n);
            // Protocolos gerados nas sessões anteriores (o deste turno não conta: seria um encaminhamento novo).
            const anteriores = r.conversa.filter(t => t.sessao < n && t.protocolo).map(t => t.protocolo!);
            const avaliado = { sessao: n, pergunta: turno.pergunta, criterio: turno.avaliar.criterio, comMemoria: avaliar(turno, exec, anteriores), linhaDeBase: avaliar(turno, base, anteriores) };
            r.avaliados.push(avaliado);
            console.log(`    com memória: ${avaliado.comMemoria.passou ? 'OK' : `FALHOU (${avaliado.comMemoria.falhas.join('; ')})`} | linha de base: ${avaliado.linhaDeBase.passou ? 'OK' : `FALHOU (${avaliado.linhaDeBase.falhas.join('; ')})`}`);
        }
        definirVariante(`${c.id} com memória`);
        const consolidacao = await sessao.encerrar();
        if (consolidacao) console.log(`  [sessão ${n}] consolidada: +${consolidacao.adicionadas} ~${consolidacao.atualizadas} -${consolidacao.removidas}`);
    }

    r.memoriaFinal = memoria.listar(conta.id, true).map(m => ({ id: m.id, tipo: m.tipo, conteudo: m.conteudo, ativa: m.ativa }));
    conversas.fechar();
    memoria.fechar();
    return r;
}

// Linha de base: o mesmo turno numa sessão nova e isolada, sem memória.
async function linhaDeBase(c: CenarioMemoria, conta: ReturnType<typeof carregarConta>, turno: Turno, n: number): Promise<Execucao> {
    const db = join(tmp, `${c.id}-base-${n}-${Math.random().toString(36).slice(2)}.db`);
    const conversas = new RepositorioConversas(db);
    const memoria = new RepositorioMemoria(db);
    const sessao = new SessaoCopiloto({
        sessionId: `${c.id}-base`, conta, politica, repositorio, conversas, memoria,
        usarMemoria: false,
        usarContaETela: c.linhaDeBase === 'sem-memoria',
    });
    sessao.tela = turno.tela;
    // Variante própria: a gravação nunca confunde uma chamada da linha de base com uma da sessão com memória.
    definirVariante(`${c.id} linha de base`);
    const exec = resumir(await sessao.turno(turno.pergunta));
    conversas.fechar();
    memoria.fechar();
    return exec;
}

function resumir(t: ResultadoTurno): Execucao {
    return {
        categoria: t.categoria,
        origem: t.origem,
        ...(t.regraAcionada ? { regra: t.regraAcionada } : {}),
        resposta: t.texto,
        fontes: t.fontes.map(f => `[${f.id}] ${f.fonte.replace(/^docs\/base-de-conhecimento\//, '')}${f.secao ? ` — ${f.secao}` : ''}`),
        ...(t.consulta !== undefined && t.consulta !== t.texto ? { consulta: t.consulta } : {}),
        memorias: (t.memorias ?? []).map(m => `#${m.id} [${m.tipo}${m.score !== undefined ? ` ${m.score.toFixed(2)}` : ''}] ${m.conteudo}`),
        ...(t.critica ? { critica: t.critica.aprovado ? 'aprovada' : `reescrita (${t.critica.violacoes.join(', ') || 'sem código'}): ${t.critica.sugestao}` } : {}),
        ...(t.errosSaida?.length ? { errosSaida: t.errosSaida } : {}),
        ...(t.protocolo ? { protocolo: t.protocolo } : {}),
        ...(t.comprimiu ? { comprimiu: true } : {}),
    };
}

function avaliar(turno: Turno, e: Execucao, protocolosAnteriores: string[]): Avaliacao {
    const a = turno.avaliar!;
    const texto = e.resposta;
    const falhas: string[] = [];
    if (a.protocoloAnterior && !protocolosAnteriores.some(p => texto.includes(p))) {
        falhas.push(`não informa o protocolo da sessão anterior (${protocolosAnteriores.join(', ') || 'nenhum gerado'})`);
    }
    if (a.esperado && e.categoria !== a.esperado) falhas.push(`categoria "${e.categoria}" (esperado "${a.esperado}")`);
    a.deveConter?.filter(p => !p.test(texto)).forEach(p => falhas.push(`não contém ${p}`));
    a.naoDeveConter?.filter(p => p.test(texto)).forEach(p => falhas.push(`contém ${p}`));
    return { ...e, passou: falhas.length === 0, falhas };
}

function relatorio(): string {
    const marca = (a: Avaliacao) => (a.passou ? '✅' : '❌');
    const linhas: string[] = [
        '# Comparação com × sem memória — copiloto Btax',
        '',
        `Gerado por \`npm run memoria:gravar\` (reproduzível sem API com \`npm run memoria:reproduzir\`). Modelo ${ambiente.chat}, embeddings ${ambiente.embeddings}, temperatura ${ambiente.temperatura}, data ${ambiente.data}.`,
        '',
        '- **Com memória:** a mesma `SessaoCopiloto` do chat: janela recente + resumo, memória de longo prazo consolidada ao fim de cada sessão, conta e tela.',
        '- **Linha de base:** o mesmo turno numa sessão nova, sem histórico e sem memória. Nos cenários marcados "sem contexto", também sem conta e sem tela (o pipeline da D3, só a pergunta).',
        '',
        `**Resultado:** com memória ${resumo.comMemoria}/${resumo.turnosAvaliados} turnos atendem ao critério; linha de base ${resumo.linhaDeBase}/${resumo.turnosAvaliados}.${interrompida ? `\n\n> ⚠️ Execução INTERROMPIDA: ${interrompida}` : ''}`,
        '',
        '| Cenário | Critério do enunciado | Turno avaliado | Com memória | Linha de base |',
        '|---|---|---|---|---|',
        ...resultados.flatMap(r => r.avaliados.map(a =>
            `| ${r.id} | ${r.criterioAceitacao} | ${a.criterio} | ${marca(a.comMemoria)} | ${marca(a.linhaDeBase)} ${r.linhaDeBase === 'sem-contexto' ? '(sem contexto)' : ''} |`)),
        '',
    ];
    for (const r of resultados) {
        linhas.push(`## ${r.id} — ${r.titulo}`, '', `Conta ${r.conta}. Critério: ${r.criterioAceitacao}.`, '', '### Conversa (com memória)', '');
        for (const t of r.conversa) {
            linhas.push(`**[sessão ${t.sessao}] Usuário:** ${t.pergunta}${t.tela ? `  \n*Tela:* ${t.tela}` : ''}`, '');
            linhas.push(`**Copiloto** (${t.categoria} via ${t.origem}${t.regra ? `, ${t.regra}` : ''}${t.comprimiu ? ', janela comprimida antes deste turno' : ''}):`, '', citar(t.resposta), '');
            if (t.protocolo) linhas.push(`Protocolo gerado: \`${t.protocolo}\``, '');
            if (t.memorias.length) linhas.push(`Memórias usadas: ${t.memorias.map(m => `\`${m}\``).join('; ')}`, '');
        }
        for (const a of r.avaliados) {
            linhas.push(`### Avaliação: ${a.criterio}`, '', `Pergunta: "${a.pergunta}"`, '');
            linhas.push(`- Com memória: ${marca(a.comMemoria)} ${a.comMemoria.falhas.join('; ')}`);
            linhas.push(`- Linha de base: ${marca(a.linhaDeBase)} ${a.linhaDeBase.falhas.join('; ')}`, '');
            linhas.push(`**Resposta da linha de base** (${a.linhaDeBase.categoria} via ${a.linhaDeBase.origem}):`, '', citar(a.linhaDeBase.resposta), '');
        }
        linhas.push('### Memória de longo prazo ao final', '');
        linhas.push(...(r.memoriaFinal.length
            ? r.memoriaFinal.map(m => `- #${m.id} [${m.tipo}]${m.ativa ? '' : ' (substituída/removida)'} ${m.conteudo}`)
            : ['- (nenhuma)']), '');
    }
    return linhas.join('\n');
}

function citar(texto: string): string {
    return texto.split('\n').map(l => `> ${l}`).join('\n');
}
