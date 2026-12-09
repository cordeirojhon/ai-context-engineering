import type { Mensagem } from '../llm/chamarModelo.ts';
import { PARAMETROS_MEMORIA, type LimitesJanela } from './parametros.ts';

export type MensagemPersistida = { id: number; role: 'user' | 'assistant'; content: string; origem: string | null };

export type JanelaComprimida = {
    resumo: string;
    resumoAteId: number;
    recentes: MensagemPersistida[];
    comprimiu: boolean;
}

// Estimativa simples e conservadora para português: ~3 caracteres por token.
export function estimarTokens(mensagens: { content: string }[]): number {
    return Math.ceil(mensagens.reduce((total, m) => total + m.content.length, 0) / 3);
}

// Janela deslizante + compressão por resumo:
// - as interações mais recentes ficam completas;
// - quando a janela passa do limite de interações OU de tokens, a metade mais antiga é incorporada
//   ao resumo (incremental) e sai da janela.
// O resumo e o ponto de corte são persistidos na sessão: não são recalculados a cada turno e
// sobrevivem à retomada com --sessao.
export async function comprimirJanela(
    resumo: string,
    resumoAteId: number,
    recentes: MensagemPersistida[],
    limites: LimitesJanela = PARAMETROS_MEMORIA.janela,
    resumir: (mensagens: Mensagem[], resumoAnterior: string) => Promise<string>,
): Promise<JanelaComprimida> {
    const excedeu = recentes.length > limites.maxInteracoes * 2 || estimarTokens(recentes) > limites.maxTokens;
    if (!excedeu || recentes.length < 4) {
        return { resumo, resumoAteId, recentes, comprimiu: false };
    }

    // Corta em número par de mensagens para não separar pergunta e resposta.
    let corte = Math.floor(recentes.length / 2);
    if (corte % 2 !== 0) corte++;
    const antigas = recentes.slice(0, corte);

    return {
        resumo: await resumir(antigas.map(paraMensagem), resumo),
        resumoAteId: antigas.at(-1)!.id,
        recentes: recentes.slice(corte),
        comprimiu: true,
    };
}

// Histórico enviado ao modelo: as respostas anteriores perdem as citações ([n], [Mn], [H]), porque a
// numeração se refere ao contexto daquele turno; repetidas no histórico, confundiriam as do turno atual.
export function paraMensagem({ role, content }: { role: 'user' | 'assistant'; content: string }): Mensagem {
    return { role, content: role === 'assistant' ? content.replace(/\s?(\[(?:\d{1,2}|M\d{1,2}|H)\])+/g, '') : content };
}
