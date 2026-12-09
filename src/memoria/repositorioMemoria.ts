import { DatabaseSync } from 'node:sqlite';
import { cosseno } from '../busca/escores.ts';
import { PARAMETROS_MEMORIA } from './parametros.ts';
import { agoraSQL } from './relogio.ts';

// Tipos de memória de longo prazo com significado na Btax:
//   preferencia    como o usuário quer ser atendido (nível de detalhe, formato, forma de tratamento);
//   progresso      etapas do onboarding e configurações já feitas ou pendentes;
//   dificuldade    dúvida recorrente ou ponto em que o usuário travou;
//   encaminhamento caso levado ao suporte, com o protocolo gerado.
export const TIPOS_MEMORIA = ['preferencia', 'progresso', 'dificuldade', 'encaminhamento'] as const;
export type TipoMemoria = typeof TIPOS_MEMORIA[number];

export type Memoria = {
    id: number;
    tipo: TipoMemoria;
    conteudo: string;
    sessionId: string;
    atualizadaEm: string;       // AAAA-MM-DD
    score?: number;             // cosseno com a consulta (só na busca)
}

export type OpcoesBuscaMemoria = {
    excluirSessao?: string;     // memórias criadas na sessão atual já estão no histórico
    referenciaPassado?: boolean;  // a pergunta cita uma conversa anterior ("onde eu parei?")
    topK?: number;
    minScore?: number;
    maxPreferencias?: number;
}

type Linha = { id: number; tipo: TipoMemoria; conteudo: string; session_id: string; embedding: Uint8Array; atualizada_em: string };

// Memória de longo prazo por conta: fatos curtos que valem entre sessões, cada um com embedding
// (para recuperação por relevância) e a sessão de origem. Atualizar = desativar + criar: o histórico
// de mudanças fica auditável.
export class RepositorioMemoria {
    private db: DatabaseSync;

    constructor(caminho: string) {
        this.db = new DatabaseSync(caminho);
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS memoria_conta (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                conta         TEXT NOT NULL,
                tipo          TEXT NOT NULL CHECK (tipo IN ('preferencia', 'progresso', 'dificuldade', 'encaminhamento')),
                conteudo      TEXT NOT NULL,
                embedding     BLOB NOT NULL,     -- Float32, como na base vetorial
                session_id    TEXT NOT NULL,
                ativa         INTEGER NOT NULL DEFAULT 1,
                criada_em     TEXT NOT NULL,
                atualizada_em TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_memoria_conta ON memoria_conta (conta, ativa);
        `);
    }

    adicionar(conta: string, tipo: TipoMemoria, conteudo: string, embedding: number[], sessionId: string): number {
        const { lastInsertRowid } = this.db.prepare(
            'INSERT INTO memoria_conta (conta, tipo, conteudo, embedding, session_id, criada_em, atualizada_em) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ).run(conta, tipo, conteudo, new Uint8Array(new Float32Array(embedding).buffer), sessionId, agoraSQL(), agoraSQL());
        return Number(lastInsertRowid);
    }

    atualizar(conta: string, id: number, conteudo: string, embedding: number[], sessionId: string): number | null {
        const antiga = this.db.prepare('SELECT tipo FROM memoria_conta WHERE id = ? AND conta = ? AND ativa = 1')
            .get(id, conta) as { tipo: TipoMemoria } | undefined;
        if (!antiga) return null;
        this.desativar(conta, id);
        return this.adicionar(conta, antiga.tipo, conteudo, embedding, sessionId);
    }

    desativar(conta: string, id: number): boolean {
        const { changes } = this.db.prepare('UPDATE memoria_conta SET ativa = 0, atualizada_em = ? WHERE id = ? AND conta = ? AND ativa = 1')
            .run(agoraSQL(), id, conta);
        return Number(changes) > 0;
    }

    esquecerTudo(conta: string): number {
        return Number(this.db.prepare('DELETE FROM memoria_conta WHERE conta = ?').run(conta).changes);
    }

    listar(conta: string, incluirInativas = false): (Memoria & { ativa: boolean })[] {
        const linhas = this.db.prepare(`
            SELECT id, tipo, conteudo, session_id, embedding, atualizada_em, ativa FROM memoria_conta
            WHERE conta = ? ${incluirInativas ? '' : 'AND ativa = 1'} ORDER BY id
        `).all(conta) as (Linha & { ativa: number })[];
        return linhas.map(l => ({ ...paraMemoria(l), ativa: l.ativa === 1 }));
    }

    // Recuperação seletiva (evita uso excessivo ou irrelevante de memória):
    // - preferências são poucas e valem para qualquer resposta: entram sempre (as mais recentes);
    // - fatos (progresso, dificuldade, encaminhamento) entram por relevância (cosseno >= minScore)
    //   ou, se a pergunta cita explicitamente uma conversa anterior, por recência;
    // - no máximo topK fatos por pergunta.
    // Só o cosseno, sem o componente de palavras-chave do RAG: termos genéricos como "módulo" ou
    // "Btax" aproximariam memórias sem relação com a pergunta.
    buscar(conta: string, embeddingConsulta: number[], opcoes: OpcoesBuscaMemoria = {}): Memoria[] {
        const {
            excluirSessao, referenciaPassado = false,
            topK = PARAMETROS_MEMORIA.topK, minScore = PARAMETROS_MEMORIA.minScore, maxPreferencias = PARAMETROS_MEMORIA.maxPreferencias,
        } = opcoes;
        const linhas = (this.db.prepare(
            'SELECT id, tipo, conteudo, session_id, embedding, atualizada_em FROM memoria_conta WHERE conta = ? AND ativa = 1',
        ).all(conta) as Linha[]).filter(l => l.session_id !== excluirSessao);

        const pontuadas = linhas.map(l => ({ ...paraMemoria(l), score: cosseno(embeddingConsulta, vetor(l.embedding)) }));

        const preferencias = pontuadas.filter(m => m.tipo === 'preferencia').sort((a, b) => b.id - a.id).slice(0, maxPreferencias);
        const fatos = pontuadas.filter(m => m.tipo !== 'preferencia');
        const relevantes = fatos.filter(m => m.score >= minScore).sort((a, b) => b.score - a.score);
        const recentes = referenciaPassado ? [...fatos].sort((a, b) => b.id - a.id) : [];
        const escolhidos = [...new Map([...relevantes, ...recentes].map(m => [m.id, m])).values()].slice(0, topK);

        return [...preferencias, ...escolhidos];
    }

    fechar() {
        this.db.close();
    }
}

function vetor(blob: Uint8Array): Float32Array {
    return new Float32Array(blob.slice().buffer);   // cópia alinhada: o Float32Array exige offset múltiplo de 4
}

function paraMemoria(l: Linha): Memoria {
    return { id: l.id, tipo: l.tipo, conteudo: l.conteudo, sessionId: l.session_id, atualizadaEm: l.atualizada_em.slice(0, 10) };
}
