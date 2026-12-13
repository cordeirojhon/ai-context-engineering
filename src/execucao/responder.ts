import { CONFIG } from '../config.ts';
import { embed } from '../llm/embed.ts';
import { buscaHibrida } from '../busca/buscaHibrida.ts';
import type { RepositorioVetorial } from '../busca/repositorioVetorial.ts';
import { TAGS } from '../instrucoes/instrucoes.ts';
import { guardaCritica } from '../regras/guardas/critica.ts';
import { guardaEntrada } from '../regras/guardas/entrada.ts';
import { guardaFiscal } from '../regras/guardas/fiscal.ts';
import { guardaSaida, removerCodigosCitados } from '../regras/guardas/saida.ts';
import type { Categoria, Etapa, ParametrosBusca, Politica, Resposta } from '../tipos.ts';
import type { Mensagem } from '../llm/chamarModelo.ts';
import type { Memoria } from '../memoria/repositorioMemoria.ts';
import { referenciaAoPassado } from '../memoria/referenciaAoPassado.ts';
import { gerarComAutocritica, gerarEmStream } from './autocritica.ts';
import { montarContexto, type BlocosDeSessao } from './contexto.ts';
import type { Conta, Tela } from './contextoUsuario.ts';

export type OpcoesResposta = {
    pergunta: string;
    politica: Politica;
    repositorio: RepositorioVetorial;
    busca?: Partial<ParametrosBusca>;
    sessao?: DadosDaSessao;
    // 'critica' (padrão): rascunho -> auditor -> reescrita. 'stream': o texto é entregue a aoGerar enquanto
    // é gerado, sem reescrita; a guarda de saída continua valendo no final.
    modo?: 'critica' | 'stream';
    aoGerar?: (trecho: string) => void;
}

// Tudo o que a sessão sabe, passado como dado: responder() não lê banco nem arquivo, então serve
// igualmente à CLI de pergunta avulsa, ao chat com memória e a uma futura API HTTP do front-end.
export type DadosDaSessao = {
    conta?: Conta;
    tela?: Tela;
    historico?: Mensagem[];             // janela recente (pares pergunta/resposta)
    perguntas?: string[];               // todas as perguntas anteriores da sessão
    resumo?: string;                    // resumo das mensagens que saíram da janela
    consulta?: string;                  // consulta de busca enriquecida (perguntas de continuação)
    // Memória de longo prazo: recebe o embedding da consulta, já calculado para a busca na base.
    buscarMemoria?: (embedding: number[], referenciaPassado: boolean) => Memoria[];
}

export function fallbackSeguro(politica: Politica): string {
    return 'Não foi possível concluir esta resposta com a segurança necessária. ' +
        `Para esta questão, procure ${politica.suporte}.`;
}

// CAMADA DE EXECUÇÃO. Cada etapa pode encerrar o atendimento antes da seguinte:
//   1. guarda de entrada   (dado sensível, tamanho)                        -> recusado, sem chamar API
//   2. guarda crítica      (fiscalização, autuação, prazo legal)           -> encaminhado, resposta fixa
//   3. guarda fiscal       (pedido explícito de cálculo/alíquota ou ilícito) -> recusado, resposta fixa
//   4. busca híbrida       (threshold de cosseno)                          -> nada acima: não encontrado, sem LLM
//      + memória de longo prazo (mesmo embedding da consulta, quando há sessão)
//   5. context injection   (regras + instruções | histórico | conta + tela + memória + documentos + pergunta)
//   6. geração + autocrítica (ou geração em stream)
//   7. guarda de saída     (padrões proibidos, números fora das fontes, citações) -> violação: fallback seguro
//   8. pós-processamento   (fontes citadas + aviso obrigatório, anexados pelo código)
export async function responder(opcoes: OpcoesResposta): Promise<Resposta> {
    const { pergunta, politica, repositorio } = opcoes;
    const parametros: ParametrosBusca = { ...CONFIG.busca, ...opcoes.busca };
    const etapas: Etapa[] = [];
    const medir = async <T>(nome: string, fn: () => T | Promise<T>, detalhe?: (r: T) => string): Promise<T> => {
        const inicio = performance.now();
        const r = await fn();
        etapas.push({ nome, ms: Math.round(performance.now() - inicio), detalhe: detalhe?.(r) });
        return r;
    };
    const fim = (categoria: Categoria, origem: Resposta['origem'], texto: string, extra: Partial<Resposta> = {}) =>
        finalizar(politica, { categoria, origem, texto, fontes: [], exibida: '', candidatos: [], etapas, ...extra });

    // 1-3. Guardas determinísticas (antes de qualquer chamada à API)
    const entrada = await medir('guarda de entrada', () => guardaEntrada(pergunta, CONFIG.maxCaracteresPergunta), r => r ? `bloqueada: ${r.motivo}` : 'ok');
    if (entrada) {
        return fim('recusado', 'guarda-entrada',
            `Não posso processar esta mensagem: ${entrada.motivo}. Por segurança, nunca compartilhe senhas, códigos, certificados digitais, CPF ou dados de cartão neste canal. A ${politica.empresa} nunca solicita essas informações.`,
            { regraAcionada: entrada.regra });
    }
    const critica = await medir('guarda de casos críticos', () => guardaCritica(pergunta, politica), r => r ? `acionada: ${r.regra}` : 'nenhum caso crítico');
    if (critica) return fim('encaminhado', 'guarda-critica', critica.resposta, { regraAcionada: critica.regra });

    const fiscal = await medir('guarda fiscal', () => guardaFiscal(pergunta, politica), r => r ? `acionada: ${r.regra}` : 'nenhum pedido explícito');
    if (fiscal) return fim('recusado', 'guarda-fiscal', fiscal.resposta, { regraAcionada: fiscal.regra });

    // 4. Busca híbrida. Numa sessão, perguntas de continuação ("e como corrijo isso?") são buscadas
    // junto com a pergunta anterior e o módulo da tela (consulta); o modelo recebe a pergunta original.
    const sessao = opcoes.sessao;
    let consulta = sessao?.consulta ?? pergunta;
    let embedding = await medir('embedding da pergunta', () => embed(consulta), v => `${v.length} dimensões${consulta !== pergunta ? ' (consulta enriquecida pela sessão)' : ''}`);

    // Memória de longo prazo, com o mesmo embedding. Se a pergunta se refere a uma conversa anterior
    // ("voltando àquela minha dúvida"), os fatos lembrados também entram na consulta da base: sem eles a
    // pergunta não tem termos para encontrar o documento do assunto.
    const referenciaPassado = referenciaAoPassado(pergunta);
    const memorias = sessao?.buscarMemoria
        ? await medir('memória de longo prazo', () => sessao.buscarMemoria!(embedding, referenciaPassado), m => `${m.length} memória(s) recuperada(s)`)
        : undefined;
    const fatosLembrados = referenciaPassado ? (memorias ?? []).filter(m => m.tipo !== 'preferencia').map(m => m.conteudo) : [];
    if (fatosLembrados.length) {
        consulta = [...fatosLembrados, consulta].join('\n');
        embedding = await medir('embedding da consulta com memória', () => embed(consulta), () => `${fatosLembrados.length} fato(s) lembrado(s) somado(s) à consulta`);
    }

    const candidatos = await medir('busca híbrida', () => buscaHibrida(consulta, embedding, repositorio.chunksParaBusca(), parametros),
        c => `${c.length} chunks avaliados, ${c.filter(x => x.acimaDoThreshold).length} acima do threshold ${parametros.threshold}, ${c.filter(x => x.injetado).length} injetados`);
    const documentos = candidatos.filter(c => c.injetado);
    const rastroSessao = sessao ? { consulta, memorias } : {};

    // Sem documento acima do threshold não há resposta, com ou sem memória: a memória personaliza,
    // quem fundamenta são os documentos (R06).
    if (documentos.length === 0) {
        return fim('nao_encontrado', 'busca',
            `Não encontrei essa informação na documentação da ${politica.empresa} disponível para consulta. ` +
            `Posso ajudar com: ${politica.escopo.permitido.join('; ')}. ` +
            `Para outros assuntos, procure ${politica.suporte}.`,
            { candidatos, regraAcionada: 'R06', ...rastroSessao });
    }

    // 5. Context injection
    const blocos: BlocosDeSessao = sessao
        ? {
            conta: sessao.conta,
            tela: sessao.tela,
            historico: sessao.historico,
            memoria: sessao.buscarMemoria ? { longoPrazo: memorias ?? [], perguntas: sessao.perguntas ?? [], resumo: sessao.resumo ?? '' } : undefined,
        }
        : {};
    const contexto = await medir('montagem do contexto', () => montarContexto(politica, documentos, pergunta, blocos),
        c => `system ${c.system.length} caracteres | user ${c.user.length} caracteres (${documentos.length} documentos)${c.historico ? ` | histórico ${c.historico.length} mensagens` : ''}`);

    // 6. Geração: com autocrítica (padrão) ou em stream
    const gerado = opcoes.modo === 'stream'
        ? await medir('geração em stream', async () => {
            const texto = await gerarEmStream(contexto, opcoes.aoGerar ?? (() => {}));
            return { rascunho: texto, final: texto, critica: undefined };
        }, () => 'sem autocrítica (modo stream)')
        : await medir('geração + autocrítica', () => gerarComAutocritica(politica, contexto),
            g => g.critica.aprovado ? 'aprovada pelo auditor' : `reescrita (violações: ${g.critica.violacoes.join(', ') || 'não especificadas'})`);
    const separado = separarTag(gerado.final);
    const { categoria } = separado;
    const { texto, removidos } = removerCodigosCitados(separado.texto);
    const ajustes = removidos.length ? [`código de regra usado como citação removido: ${removidos.join(', ')}`] : undefined;

    // 7. Guarda de saída
    const fontesDeSessao = blocos.memoria ? { memorias: blocos.memoria.longoPrazo.length, historico: blocos.memoria.perguntas.length > 0 } : undefined;
    const saida = await medir('guarda de saída', () => guardaSaida(texto, categoria, documentos.map(d => d.texto), fontesDeSessao),
        v => v.valida ? `ok (citações: ${[...v.citacoes.map(n => `[${n}]`), ...v.citacoesMemoria.map(c => `[${c}]`)].join('') || 'nenhuma'})` : v.erros.join('; '));
    const extra = { candidatos, contexto, rascunho: gerado.rascunho, critica: gerado.critica, ajustes, ...rastroSessao };
    if (!saida.valida) {
        return fim('encaminhado', 'guarda-saida', fallbackSeguro(politica), { ...extra, errosSaida: saida.erros, descartada: gerado.final });
    }

    // 8. Fontes citadas (somente as que a resposta usou)
    const fontes = saida.citacoes.map(n => ({ id: n, fonte: documentos[n - 1].fonte, secao: documentos[n - 1].secao }));
    const fontesMemoria = saida.citacoesMemoria.map(c => c === 'H'
        ? '[H] conversa desta sessão'
        : `[${c}] memória da conta: ${blocos.memoria!.longoPrazo[Number(c.slice(1)) - 1].conteudo}`);
    return fim(categoria, 'modelo', texto, { ...extra, fontes, ...(fontesMemoria.length ? { fontesMemoria } : {}) });
}

// Pós-processamento feito pelo código (não depende do modelo): lista de fontes + aviso obrigatório (R11).
function finalizar(politica: Politica, r: Resposta): Resposta {
    const linhas = [
        ...r.fontes.map(f => `[${f.id}] ${f.fonte}${f.secao ? ` — ${f.secao}` : ''}`),
        ...(r.fontesMemoria ?? []),
    ];
    const fontes = linhas.length ? `\n\nFontes:\n${linhas.join('\n')}` : '';
    return { ...r, exibida: `${r.texto}${fontes}\n\n${politica.disclaimer}` };
}

export function separarTag(bruto: string): { categoria: Categoria; texto: string } {
    const t = bruto.trim();
    for (const [categoria, tag] of Object.entries(TAGS)) {
        const i = t.indexOf(tag);
        if (i !== -1 && i < 40) return { categoria: categoria as Categoria, texto: t.slice(i + tag.length).trim() };
    }
    return { categoria: 'indefinido', texto: t };
}
