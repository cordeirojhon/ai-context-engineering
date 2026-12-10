import { clienteChat, PROVEDORES, TEMPERATURE, type Papel } from '../clients/openai.ts';
import { comCacheTexto } from './cache.ts';
import { rateLimitChat } from './rateLimit.ts';
import { withRetry } from './withRetry.ts';

export type Mensagem = { role: 'system' | 'user' | 'assistant'; content: string };

// Chamada ao modelo com rate limit, retry e gravação/reprodução (LLM_MODE).
// O papel escolhe o provedor (ver src/clients/openai.ts): o gerador pode ser o Gemini ou o modelo
// fine-tuned no Ollama; o apoio (auditor, resumo, extrator de memória) é sempre o Gemini.
// A chave da gravação contém o modelo, então respostas de provedores diferentes não se misturam.
// O cliente só é criado se a fixture não existir: no replay nenhuma chave é exigida.
export async function chamarModelo(mensagens: Mensagem[], papel: Papel): Promise<string> {
    const provedor = PROVEDORES[papel];
    const requisicao = { tipo: 'chat', model: provedor.modelo, temperature: TEMPERATURE, messages: mensagens };
    return comCacheTexto(requisicao, () => withRetry(async () => {
        if (provedor.nome === 'gemini') await rateLimitChat(); // o Ollama local não tem cota
        const response = await clienteChat(provedor).chat.completions.create({
            model: requisicao.model,
            temperature: requisicao.temperature,
            messages: requisicao.messages,
        });
        return response.choices[0].message?.content ?? '';
    }));
}

// Mesma chamada em stream, sempre do gerador: cada trecho é entregue a aoReceber assim que chega.
// A chave da gravação é a mesma de chamarModelo (a resposta não depende de ser em stream);
// no replay a resposta gravada é entregue de uma vez.
export async function chamarModeloStream(mensagens: Mensagem[], aoReceber: (trecho: string) => void): Promise<string> {
    const provedor = PROVEDORES.gerador;
    const requisicao = { tipo: 'chat', model: provedor.modelo, temperature: TEMPERATURE, messages: mensagens };
    let entregue = false;
    const resposta = await comCacheTexto(requisicao, async () => {
        const stream = await withRetry(async () => {
            if (provedor.nome === 'gemini') await rateLimitChat();
            return clienteChat(provedor).chat.completions.create({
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
