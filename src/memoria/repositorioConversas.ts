import { DatabaseSync } from 'node:sqlite';
import type { ResultadoCritica } from '../tipos.ts';
import type { MensagemPersistida } from './janela.ts';
import { agora, agoraSQL, sufixoProtocolo } from './relogio.ts';

export type Sessao = {
    sessionId: string;
    conta: string;
    resumo: string;
    resumoAteId: number;        // última mensagem já incorporada ao resumo
    consolidadoAteId: number;   // última mensagem já transformada em memória de longo prazo
}

export type Critica = {
    criadaEm: string; sessionId: string; pergunta: string; aprovado: boolean;
    critica: ResultadoCritica; rascunho: string; final: string;
}

// Persistência das conversas (memória de curto prazo), da trilha de auditoria da autocrítica e dos
// encaminhamentos ao suporte. Um único arquivo SQLite, separado da base vetorial.
export class RepositorioConversas {
    private db: DatabaseSync;

    constructor(caminho: string) {
        this.db = new DatabaseSync(caminho);
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS sessoes (
                session_id         TEXT PRIMARY KEY,
                conta              TEXT NOT NULL,
                resumo             TEXT NOT NULL DEFAULT '',
                resumo_ate_id      INTEGER NOT NULL DEFAULT 0,
                consolidado_ate_id INTEGER NOT NULL DEFAULT 0,
                criada_em          TEXT NOT NULL,
                atualizada_em      TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS mensagens (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL REFERENCES sessoes(session_id),
                role       TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
                content    TEXT NOT NULL,
                origem     TEXT,             -- etapa que produziu a resposta (modelo, guarda-fiscal, busca...)
                criada_em  TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_mensagens_sessao ON mensagens (session_id, id);
            CREATE TABLE IF NOT EXISTS log_critica (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                pergunta   TEXT NOT NULL,
                aprovado   INTEGER NOT NULL,
                critica    TEXT NOT NULL,     -- veredito do auditor (JSON)
                rascunho   TEXT NOT NULL,
                final      TEXT NOT NULL,
                criada_em  TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS encaminhamentos (
                protocolo  TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                conta      TEXT NOT NULL,
                motivo     TEXT NOT NULL,     -- regra/gatilho que levou ao encaminhamento
                mensagem   TEXT NOT NULL,
                criada_em  TEXT NOT NULL
            );
        `);
    }

    // Garante que a sessão pertence à conta: sem isso, "--sessao <id> --conta <outra>" carregaria a
    // conversa de outro cliente.
    abrirSessao(sessionId: string, conta: string): Sessao {
        const existente = this.sessao(sessionId);
        if (existente) {
            if (existente.conta !== conta) throw new Error(`A sessão ${sessionId} pertence a outra conta.`);
            return existente;
        }
        this.db.prepare('INSERT INTO sessoes (session_id, conta, criada_em, atualizada_em) VALUES (?, ?, ?, ?)')
            .run(sessionId, conta, agoraSQL(), agoraSQL());
        return this.sessao(sessionId)!;
    }

    sessao(sessionId: string): Sessao | undefined {
        const r = this.db.prepare(`
            SELECT session_id AS sessionId, conta, resumo, resumo_ate_id AS resumoAteId, consolidado_ate_id AS consolidadoAteId
            FROM sessoes WHERE session_id = ?`).get(sessionId) as Sessao | undefined;
        return r ? { ...r } : undefined;
    }

    salvar(sessionId: string, role: 'user' | 'assistant', content: string, origem: string | null): number {
        const { lastInsertRowid } = this.db.prepare(
            'INSERT INTO mensagens (session_id, role, content, origem, criada_em) VALUES (?, ?, ?, ?, ?)',
        ).run(sessionId, role, content, origem, agoraSQL());
        this.db.prepare('UPDATE sessoes SET atualizada_em = ? WHERE session_id = ?').run(agoraSQL(), sessionId);
        return Number(lastInsertRowid);
    }

    mensagensApos(sessionId: string, aposId: number): MensagemPersistida[] {
        return (this.db.prepare(
            'SELECT id, role, content, origem FROM mensagens WHERE session_id = ? AND id > ? ORDER BY id',
        ).all(sessionId, aposId) as MensagemPersistida[]).map(m => ({ ...m }));
    }

    perguntas(sessionId: string): string[] {
        return (this.db.prepare(
            "SELECT content FROM mensagens WHERE session_id = ? AND role = 'user' ORDER BY id",
        ).all(sessionId) as { content: string }[]).map(r => r.content);
    }

    atualizarResumo(sessionId: string, resumo: string, ateId: number): void {
        this.db.prepare('UPDATE sessoes SET resumo = ?, resumo_ate_id = ?, atualizada_em = ? WHERE session_id = ?')
            .run(resumo, ateId, agoraSQL(), sessionId);
    }

    marcarConsolidada(sessionId: string, ateId: number): void {
        this.db.prepare('UPDATE sessoes SET consolidado_ate_id = ?, atualizada_em = ? WHERE session_id = ?')
            .run(ateId, agoraSQL(), sessionId);
    }

    // Sessões da conta com mensagens ainda não transformadas em memória (ex.: o terminal foi fechado
    // antes do "sair"). São consolidadas na próxima abertura.
    pendentesDeConsolidacao(conta: string): Sessao[] {
        return (this.db.prepare(`
            SELECT s.session_id AS sessionId, s.conta, s.resumo, s.resumo_ate_id AS resumoAteId, s.consolidado_ate_id AS consolidadoAteId
            FROM sessoes s
            WHERE s.conta = ?
              AND EXISTS (SELECT 1 FROM mensagens m WHERE m.session_id = s.session_id AND m.id > s.consolidado_ate_id)
            ORDER BY s.criada_em, s.rowid
        `).all(conta) as Sessao[]).map(s => ({ ...s }));
    }

    // Trilha de auditoria da autocrítica: veredito, rascunho e resposta final de cada turno gerado pelo modelo.
    registrarCritica(sessionId: string, pergunta: string, critica: ResultadoCritica, rascunho: string, final: string): void {
        this.db.prepare(
            'INSERT INTO log_critica (session_id, pergunta, aprovado, critica, rascunho, final, criada_em) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ).run(sessionId, pergunta, critica.aprovado ? 1 : 0, JSON.stringify(critica), rascunho, final, agoraSQL());
    }

    criticas(opcoes: { limite: number; somenteReprovadas: boolean }): Critica[] {
        const linhas = this.db.prepare(`
            SELECT criada_em, session_id, pergunta, aprovado, critica, rascunho, final FROM log_critica
            ${opcoes.somenteReprovadas ? 'WHERE aprovado = 0' : ''} ORDER BY id DESC LIMIT ?
        `).all(opcoes.limite) as Record<string, string | number>[];
        return linhas.map(l => ({
            criadaEm: String(l.criada_em), sessionId: String(l.session_id), pergunta: String(l.pergunta),
            aprovado: l.aprovado === 1, critica: JSON.parse(String(l.critica)), rascunho: String(l.rascunho), final: String(l.final),
        }));
    }

    // Simula a abertura de um chamado na fila do suporte da Btax.
    encaminhar(sessionId: string, conta: string, motivo: string, mensagem: string): string {
        const protocolo = `BTX-${agora().toISOString().replace(/\D/g, '').slice(0, 14)}-${sufixoProtocolo()}`;
        this.db.prepare('INSERT INTO encaminhamentos (protocolo, session_id, conta, motivo, mensagem, criada_em) VALUES (?, ?, ?, ?, ?, ?)')
            .run(protocolo, sessionId, conta, motivo, mensagem, agoraSQL());
        return protocolo;
    }

    fechar() {
        this.db.close();
    }
}
