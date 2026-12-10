import * as crypto from 'node:crypto';
import * as readline from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { CONFIG } from '../config.ts';
import { AUDITOR_MODEL, CHAT_MODEL, CHAT_PROVIDER } from '../clients/openai.ts';
import { RepositorioVetorial } from '../busca/repositorioVetorial.ts';
import { carregarConta, descreverTela, interpretarTela, MODULOS } from '../execucao/contextoUsuario.ts';
import { SessaoCopiloto, type ResultadoTurno } from '../execucao/sessao.ts';
import { verificarDesatualizacao } from '../ingestao/pipeline.ts';
import { consolidarPendentes } from '../memoria/consolidarSessao.ts';
import { RepositorioConversas } from '../memoria/repositorioConversas.ts';
import { RepositorioMemoria } from '../memoria/repositorioMemoria.ts';
import { carregarPolitica } from '../regras/carregarPolitica.ts';
import { debugResposta } from './debug.ts';
import { filtroDeTag } from './filtroDeTag.ts';

// Chat do copiloto com sessão e memória.
// Uso: npm run chat -- [--conta 1001] [--sessao <id>] [--tela "de-para competência 10/2026"]
//                      [--stream] [--sem-memoria] [--ver-memoria] [--debug]
// Comandos durante a conversa: /tela <módulo> [filtros], /tela limpar, /memoria, /esquecer, /auditoria, /ajuda, sair
const { values: args } = parseArgs({
    options: {
        conta: { type: 'string', default: '1001' },
        sessao: { type: 'string' },
        tela: { type: 'string' },
        stream: { type: 'boolean', default: false },
        'sem-memoria': { type: 'boolean', default: false },
        'ver-memoria': { type: 'boolean', default: false },
        debug: { type: 'boolean', default: false },
    },
});

const modo = args.stream ? 'stream' : 'critica';
const usarMemoria = !args['sem-memoria'];

let sessao: SessaoCopiloto;
const repositorio = new RepositorioVetorial(CONFIG.db);
const conversas = new RepositorioConversas(CONFIG.dbCopiloto);
const memoria = new RepositorioMemoria(CONFIG.dbCopiloto);
try {
    const conta = carregarConta(args.conta!);
    sessao = new SessaoCopiloto({
        sessionId: args.sessao || crypto.randomUUID(),
        conta,
        politica: carregarPolitica(),
        repositorio,
        conversas,
        memoria,
        usarMemoria,
        modo,
    });
    if (args.tela) sessao.tela = interpretarTela(args.tela);
} catch (error) {
    console.error(`Erro: ${(error as Error).message}`);
    process.exit(1);
}
const { conta } = sessao.opcoes;

if (repositorio.estatisticas().chunks === 0) {
    console.error('A base vetorial está vazia. Execute "npm run ingest" antes de conversar.');
    process.exit(1);
}
const avisos = verificarDesatualizacao([CONFIG.diretorioBase], repositorio);
if (avisos.length) console.warn(`Aviso: a base está desatualizada (rode "npm run ingest"):\n${avisos.map(a => `  - ${a}`).join('\n')}\n`);

console.log(`Btax — copiloto | ${conta.usuario} (${conta.papel}), ${conta.empresa} | modo: ${modo} | memória: ${usarMemoria ? 'ativa' : 'desativada'}`);
console.log(`[modelos] gerador: ${CHAT_MODEL} (${CHAT_PROVIDER}) | auditor, resumo e memória: ${AUDITOR_MODEL} (gemini)`);
if (usarMemoria) {
    try {
        const pendentes = await consolidarPendentes(conta, conversas, memoria, sessao.sessionId);
        if (pendentes) console.log(`[memória] ${pendentes} sessão(ões) anterior(es) consolidada(s) na memória de longo prazo.`);
    } catch (error) {
        console.warn(`[memória] Não foi possível consolidar sessões anteriores agora: ${(error as Error).message}`);
    }
    const retomadas = conversas.perguntas(sessao.sessionId).length;
    console.log(`[memória] ${memoria.listar(conta.id).length} lembrança(s) registrada(s) para esta conta${retomadas ? ` | sessão retomada com ${retomadas} pergunta(s)` : ''}.`);
}
if (sessao.tela) console.log(`[tela] ${resumoTela()}`);
console.log('Digite /ajuda para ver os comandos ou "sair" para encerrar.\n');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: 'Você: ' });
// Ctrl+C fecha a entrada em vez de matar o processo: assim a sessão ainda é consolidada na memória.
rl.on('SIGINT', () => rl.close());

// O iterador guarda as linhas que chegam enquanto um turno está em andamento (ex.: entrada por pipe).
// Termina com "sair", Ctrl+C, Ctrl+D ou fim da entrada.
rl.prompt();
for await (const linha of rl) {
    const entrada = linha.trim();
    if (entrada.toLowerCase() === 'sair') break;
    if (entrada.startsWith('/')) comando(entrada);
    else if (entrada) await atender(entrada);
    rl.prompt();
}
rl.close();

if (usarMemoria) {
    try {
        const r = await sessao.encerrar();
        if (r && r.adicionadas + r.atualizadas + r.removidas > 0) {
            console.log(`[memória] Memória atualizada: ${r.adicionadas} nova(s), ${r.atualizadas} atualizada(s), ${r.removidas} removida(s).`);
        }
    } catch (error) {
        console.warn(`[memória] Não foi possível consolidar agora; será feito na próxima abertura (${(error as Error).message}).`);
    }
}
console.log(`\nPara retomar esta conversa: npm run chat -- --conta ${conta.id} --sessao ${sessao.sessionId}`);
repositorio.fechar();
conversas.fechar();
memoria.fechar();

async function atender(pergunta: string) {
    if (modo === 'critica') process.stdout.write('\n(gerando e revisando a resposta...)\n');
    else process.stdout.write('\nBtax: ');

    const filtro = filtroDeTag(t => process.stdout.write(t));
    let r: ResultadoTurno;
    try {
        r = await sessao.turno(pergunta, t => filtro.receber(t));
        filtro.concluir();
    } catch (error) {
        // Após esgotar os retries: informa e mantém o chat vivo.
        console.error(`\n[erro] Não foi possível obter a resposta: ${(error as Error).message}\n`);
        return;
    }
    if (args.debug) debugResposta(r, { ...CONFIG.busca });
    imprimir(r);
}

function imprimir(r: ResultadoTurno) {
    const transmitida = modo === 'stream' && (r.origem === 'modelo' || r.origem === 'guarda-saida');
    if (transmitida && r.origem === 'guarda-saida') {
        console.log(`\n\n[guarda de saída] A resposta acima violou regras (${r.errosSaida?.join('; ')}) e foi descartada.`);
        console.log(`Btax: ${r.exibida}`);
    } else if (transmitida) {
        // O texto já foi exibido; faltam as fontes e o aviso, acrescentados pelo código.
        console.log(r.exibida.slice(r.texto.length));
    } else {
        if (r.origem === 'guarda-saida') console.log(`[guarda de saída] Resposta descartada (${r.errosSaida?.join('; ')}).`);
        console.log(`\nBtax: ${r.exibida}`);
    }

    // Observabilidade: compressão, memórias usadas, reescrita da autocrítica e encaminhamento.
    if (r.comprimiu) console.log('[memória] Conversa longa: as mensagens mais antigas foram resumidas e o resumo foi salvo na sessão.');
    if (args['ver-memoria'] && r.memorias?.length) {
        console.log(`[memória] Usadas nesta resposta:\n${r.memorias.map(m => `  #${m.id} [${m.tipo}${m.score !== undefined ? ` ${m.score.toFixed(2)}` : ''}] ${m.conteudo}`).join('\n')}`);
    }
    if (r.critica && !r.critica.aprovado) {
        console.log(`[autocrítica] Resposta reescrita | violações: ${r.critica.violacoes.join(', ') || 'não especificadas'} | motivo: ${r.critica.sugestao}`);
    }
    if (r.protocolo) console.log(`>> Caso registrado para o suporte da ${sessao.opcoes.politica.empresa}. Protocolo: ${r.protocolo}`);
    console.log();
}

function comando(entrada: string) {
    const [nome, ...resto] = entrada.slice(1).split(/\s+/);
    const argumento = resto.join(' ');
    switch (nome.toLowerCase()) {
        case 'tela':
            if (!argumento) {
                console.log(`[tela] ${sessao.tela ? resumoTela() : 'nenhuma tela informada'}\n`);
            } else if (argumento === 'limpar') {
                sessao.tela = undefined;
                console.log('[tela] Contexto de tela removido.\n');
            } else {
                try {
                    sessao.tela = interpretarTela(argumento);
                    console.log(`[tela] ${resumoTela()}\n`);
                } catch (error) {
                    console.log(`[tela] ${(error as Error).message}\n`);
                }
            }
            return;
        case 'memoria':
        case 'memória': {
            const lista = memoria.listar(conta.id);
            console.log(lista.length
                ? `[memória] ${lista.length} lembrança(s) da conta ${conta.id}:\n${lista.map(m => `  #${m.id} [${m.tipo}, ${m.atualizadaEm}] ${m.conteudo}`).join('\n')}\n`
                : '[memória] Nenhuma lembrança registrada para esta conta.\n');
            return;
        }
        case 'auditoria': {
            const lista = conversas.criticas({ limite: 5, somenteReprovadas: argumento === 'reprovadas' });
            console.log(lista.length
                ? lista.map(c => `[auditoria] ${c.criadaEm} | ${c.aprovado ? 'aprovada' : `REPROVADA (${c.critica.violacoes.join(', ') || 'sem código'}): ${c.critica.sugestao}`}\n  pergunta: ${c.pergunta}`).join('\n') + '\n'
                : '[auditoria] Nenhum registro.\n');
            return;
        }
        case 'esquecer':
            console.log(`[memória] ${memoria.esquecerTudo(conta.id)} lembrança(s) apagada(s) da conta ${conta.id}.\n`);
            return;
        default:
            console.log(`Comandos:
  /tela <módulo> [filtros]   informa a tela aberta (módulos: ${MODULOS.join(', ')}); filtros separados por ";"
  /tela                      mostra a tela atual; "/tela limpar" remove
  /memoria                   lista o que o copiloto lembra desta conta
  /esquecer                  apaga a memória de longo prazo desta conta
  /auditoria [reprovadas]    últimos vereditos da autocrítica (trilha de auditoria)
  sair                       encerra e consolida a conversa na memória
`);
    }
}

function resumoTela() {
    return descreverTela(sessao.tela!).replace(/\n/g, ' | ').replace(/- /g, '');
}
