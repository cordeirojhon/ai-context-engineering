import type { RepositorioVetorial } from '../busca/repositorioVetorial.ts';
import { TAGS } from '../instrucoes/instrucoes.ts';
import { comprimirJanela, paraMensagem } from '../memoria/janela.ts';
import { PARAMETROS_MEMORIA, type LimitesJanela } from '../memoria/parametros.ts';
import { consultaDeBusca } from '../memoria/referenciaAoPassado.ts';
import type { RepositorioConversas } from '../memoria/repositorioConversas.ts';
import type { RepositorioMemoria } from '../memoria/repositorioMemoria.ts';
import { consolidarSessao, type ResultadoConsolidacao } from '../memoria/consolidarSessao.ts';
import { resumirHistorico } from '../memoria/resumirHistorico.ts';
import type { ParametrosBusca, Politica, Resposta } from '../tipos.ts';
import type { Conta, Tela } from './contextoUsuario.ts';
import { responder, type DadosDaSessao } from './responder.ts';

export type OpcoesSessao = {
    sessionId: string;
    conta: Conta;
    politica: Politica;
    repositorio: RepositorioVetorial;
    conversas: RepositorioConversas;
    memoria: RepositorioMemoria;
    usarMemoria?: boolean;          // false: sem histórico, sem resumo e sem memória de longo prazo (padrão: true)
    usarContaETela?: boolean;       // false: não injeta <conta> nem <tela> (padrão: true)
    modo?: 'critica' | 'stream';
    limitesJanela?: LimitesJanela;
    busca?: Partial<ParametrosBusca>;
}

export type ResultadoTurno = Resposta & {
    protocolo?: string;             // encaminhamento registrado para o suporte
    comprimiu: boolean;             // a janela foi resumida antes deste turno
}

// Uma sessão do copiloto: junta a memória de curto prazo (janela + resumo), a memória de longo prazo
// (fatos da conta entre sessões), o contexto do usuário (conta e tela) e o pipeline de resposta.
// É o mesmo código usado pelo chat e pela comparação com/sem memória.
export class SessaoCopiloto {
    readonly opcoes: OpcoesSessao;
    tela?: Tela;                    // alterada pelo comando /tela (no front-end: a rota aberta)

    constructor(opcoes: OpcoesSessao) {
        this.opcoes = { usarMemoria: true, usarContaETela: true, modo: 'critica', ...opcoes };
        opcoes.conversas.abrirSessao(opcoes.sessionId, opcoes.conta.id);
    }

    get sessionId() {
        return this.opcoes.sessionId;
    }

    async turno(pergunta: string, aoGerar?: (trecho: string) => void): Promise<ResultadoTurno> {
        const { sessionId, conta, conversas, memoria, usarMemoria, usarContaETela } = this.opcoes;

        const curto = usarMemoria ? await this.memoriaCurtoPrazo() : undefined;
        const tela = usarContaETela ? this.tela : undefined;
        const perguntaAnterior = curto?.perguntas.at(-1);

        const sessao: DadosDaSessao = {
            conta: usarContaETela ? conta : undefined,
            tela,
            historico: curto?.historico,
            perguntas: curto?.perguntas,
            resumo: curto?.resumo,
            consulta: consultaDeBusca(pergunta, perguntaAnterior, tela?.modulo),
            buscarMemoria: usarMemoria
                ? (embedding, referenciaPassado) => memoria.buscar(conta.id, embedding, { excluirSessao: sessionId, referenciaPassado })
                : undefined,
        };

        const r = await responder({
            pergunta,
            politica: this.opcoes.politica,
            repositorio: this.opcoes.repositorio,
            busca: this.opcoes.busca,
            modo: this.opcoes.modo,
            aoGerar,
            sessao,
        });

        const final = `${TAGS[r.categoria as keyof typeof TAGS] ?? ''}\n${r.texto}`.trim();
        if (r.critica && r.rascunho !== undefined) conversas.registrarCritica(sessionId, pergunta, r.critica, r.rascunho, final);

        const protocolo = r.categoria === 'encaminhado'
            ? conversas.encaminhar(sessionId, conta.id, r.regraAcionada ?? r.origem, pergunta)
            : undefined;

        // Mensagens barradas pela guarda de entrada podem conter dados sensíveis: não são persistidas.
        if (r.origem !== 'guarda-entrada') {
            conversas.salvar(sessionId, 'user', pergunta, r.origem);
            // O protocolo entra no histórico para que o copiloto (e a memória) possam citá-lo depois.
            conversas.salvar(sessionId, 'assistant', protocolo ? `${final}\n\nProtocolo de encaminhamento gerado: ${protocolo}` : final, r.origem);
        }

        return { ...r, protocolo, comprimiu: curto?.comprimiu ?? false };
    }

    // Ao encerrar: as mensagens novas da sessão viram memória de longo prazo.
    async encerrar(): Promise<ResultadoConsolidacao | null> {
        if (!this.opcoes.usarMemoria) return null;
        return consolidarSessao(this.sessionId, this.opcoes.conta, this.opcoes.conversas, this.opcoes.memoria);
    }

    // Janela deslizante com resumo: só as mensagens depois do último corte entram como histórico;
    // as anteriores estão no resumo persistido. A lista de perguntas da sessão é sempre completa.
    private async memoriaCurtoPrazo() {
        const { sessionId, conversas } = this.opcoes;
        const registro = conversas.sessao(sessionId)!;
        const janela = await comprimirJanela(
            registro.resumo,
            registro.resumoAteId,
            conversas.mensagensApos(sessionId, registro.resumoAteId),
            this.opcoes.limitesJanela ?? PARAMETROS_MEMORIA.janela,
            resumirHistorico,
        );
        if (janela.comprimiu) conversas.atualizarResumo(sessionId, janela.resumo, janela.resumoAteId);

        return {
            historico: janela.recentes.map(paraMensagem),
            perguntas: conversas.perguntas(sessionId),
            resumo: janela.resumo,
            comprimiu: janela.comprimiu,
        };
    }
}
