import { openai, CHAT_MODEL, TEMPERATURE } from '../clients/openai.ts';
import { comCacheTexto } from './cache.ts';
import { rateLimitChat } from './rateLimit.ts';
import { withRetry } from './withRetry.ts';

export type Mensagem = { role: 'system' | 'user' | 'assistant'; content: string };

// Chamada ao modelo com rate limit, retry e gravação/reprodução (LLM_MODE).
export async function chamarModelo(mensagens: Mensagem[]): Promise<string> {
    const requisicao = { tipo: 'chat', model: CHAT_MODEL, temperature: TEMPERATURE, messages: mensagens };
    return comCacheTexto(requisicao, () => withRetry(async () => {
        await rateLimitChat();
        const response = await openai().chat.completions.create({
            model: requisicao.model,
            temperature: requisicao.temperature,
            messages: requisicao.messages,
        });
        return response.choices[0].message?.content ?? '';
    }));
}

// Mesma chamada em stream: cada trecho é entregue a aoReceber assim que chega.
// A chave da gravação é a mesma de chamarModelo (a resposta não depende de ser em stream);
// no replay a resposta gravada é entregue de uma vez.
export async function chamarModeloStream(mensagens: Mensagem[], aoReceber: (trecho: string) => void): Promise<string> {
    const requisicao = { tipo: 'chat', model: CHAT_MODEL, temperature: TEMPERATURE, messages: mensagens };
    let entregue = false;
    const resposta = await comCacheTexto(requisicao, async () => {
        const stream = await withRetry(async () => {
            await rateLimitChat();
            return openai().chat.completions.create({
                model: requisicao.model,
                temperature: requisicao.temperature,
                messages: requisicao.messages,
                stream: true,
            });
        });
        let completa = '';
        for await (const chunk of stream) {
            const trecho = chunk.choices[0]?.delta?.content;
            if (trecho) {
                aoReceber(trecho);
                completa += trecho;
            }
        }
        entregue = true;
        return completa;
    });
    if (!entregue) aoReceber(resposta);
    return resposta;
}
