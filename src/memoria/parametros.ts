// Parâmetros da memória num lugar só (ver docs/memoria.md).
export const PARAMETROS_MEMORIA = {
    // Memória de longo prazo (fatos entre sessões)
    minScore: 0.65,             // cosseno mínimo para um fato entrar por relevância
    topK: 3,                    // máximo de fatos (progresso, dificuldade, encaminhamento) por pergunta
    maxPreferencias: 5,         // preferências entram sempre, até este limite
    maxCaracteres: 220,         // tamanho máximo de cada memória

    // Memória de curto prazo (janela da sessão)
    janela: {
        maxInteracoes: Number(process.env.MAX_INTERACTIONS ?? 10),      // pares pergunta/resposta mantidos completos
        maxTokens: Number(process.env.MAX_HISTORY_TOKENS ?? 3000),      // estimativa de tokens da janela
    },
    maxPerguntasListadas: 8,    // perguntas da sessão listadas no bloco <memoria> (a primeira nunca é omitida)
};

export type LimitesJanela = typeof PARAMETROS_MEMORIA.janela;
