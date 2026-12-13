import OpenAi from "openai";

// O SDK da OpenAI é usado apenas como cliente HTTP: o Gemini e o Ollama expõem a mesma API
// compatível com OpenAI, então trocar de provedor é trocar baseURL, chave e modelo.
//
// Cada chamada de chat tem um papel, e cada papel tem o seu provedor:
//   gerador  escreve a resposta ao usuário (rascunho, reescrita da autocrítica e modo stream).
//            CHAT_PROVIDER=gemini (padrão) usa o Gemini; CHAT_PROVIDER=ollama usa o modelo
//            fine-tuned da D4 servido localmente (fine-tuning/ollama/Modelfile). Cada provedor tem
//            a sua variável de modelo (CHAT_MODEL no Gemini, OLLAMA_MODEL no Ollama), para que um
//            CHAT_MODEL do Gemini definido no .env não seja enviado ao Ollama.
//   apoio    auditor da autocrítica, resumo da janela de conversa e extrator de memória. Os três
//            precisam devolver JSON ou seguir instruções longas com precisão, o que um modelo de
//            1.5B não sustenta, então ficam sempre no Gemini, qualquer que seja o gerador.
//   juiz     avaliador da comparação de modelos (npm run modelos:comparar). Fica fora do copiloto e é
//            um modelo de outra geração, diferente dos dois comparados, para reduzir o viés de autoavaliação.
//            (O gemini-3.5-flash, mais forte, tem só 20 requisições/dia no plano gratuito; a comparação faz 152.)
// Os embeddings também ficam sempre no Gemini: a base vetorial e o threshold foram calibrados com
// gemini-embedding-001, e trocar o modelo de embedding exigiria reingerir e recalibrar.
//
// Os clientes são criados sob demanda: no modo LLM_MODE=replay a API nunca é chamada e a chave
// não é necessária (ex.: CI).
export type Papel = "gerador" | "apoio" | "juiz";
export type NomeProvedor = "gemini" | "ollama";

type Provedor = { nome: NomeProvedor; baseURL: string; modelo: string };

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";
const GEMINI_CHAT = "gemini-3.1-flash-lite";

export const CHAT_PROVIDER: NomeProvedor = (() => {
  const nome = process.env.CHAT_PROVIDER ?? "gemini";
  if (nome !== "gemini" && nome !== "ollama") {
    throw new Error(`CHAT_PROVIDER inválido: "${nome}" (use gemini ou ollama).`);
  }
  return nome;
})();

function provedorDoGerador(nome: NomeProvedor): Provedor {
  return nome === "ollama"
    ? { nome: "ollama", baseURL: process.env.OLLAMA_BASE_URL || "http://localhost:11434/v1", modelo: process.env.OLLAMA_MODEL || "btax-qwen-ft" }
    : { nome: "gemini", baseURL: GEMINI_BASE_URL, modelo: process.env.CHAT_MODEL || GEMINI_CHAT };
}

export const PROVEDORES: Record<Papel, Provedor> = {
  gerador: provedorDoGerador(CHAT_PROVIDER),
  apoio: { nome: "gemini", baseURL: GEMINI_BASE_URL, modelo: process.env.AUDITOR_MODEL || GEMINI_CHAT },
  juiz: { nome: "gemini", baseURL: GEMINI_BASE_URL, modelo: process.env.JUIZ_MODEL || "gemini-3.5-flash-lite" },
};

// Troca o gerador em tempo de execução. Usado só pela comparação de modelos, que roda o mesmo
// pipeline com o Gemini e com o modelo fine-tuned no mesmo processo. Devolve o modelo ativo.
export function usarGerador(nome: NomeProvedor): string {
  PROVEDORES.gerador = provedorDoGerador(nome);
  return PROVEDORES.gerador.modelo;
}

export const CHAT_MODEL = PROVEDORES.gerador.modelo;
export const AUDITOR_MODEL = PROVEDORES.apoio.modelo;
export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "gemini-embedding-001";

// Temperatura 0 reduz a variação entre execuções (critério de consistência).
export const TEMPERATURE = Number(process.env.TEMPERATURE ?? 0);

const clientes = new Map<NomeProvedor, OpenAi>();

function cliente(provedor: Provedor): OpenAi {
  let c = clientes.get(provedor.nome);
  if (!c) {
    c = provedor.nome === "ollama"
      // O Ollama não autentica, mas o SDK exige uma chave não vazia.
      ? new OpenAi({ apiKey: "ollama", baseURL: provedor.baseURL })
      : new OpenAi({ apiKey: chaveGemini(), baseURL: provedor.baseURL });
    clientes.set(provedor.nome, c);
  }
  return c;
}

function chaveGemini(): string {
  if (!process.env.GOOGLE_API_KEY) {
    throw new Error('GOOGLE_API_KEY não definida. Execute "npm run env:setup" e preencha a chave em .env.local (ou use LLM_MODE=replay para reproduzir as execuções gravadas).');
  }
  return process.env.GOOGLE_API_KEY;
}

export function clienteChat(provedor: Provedor): OpenAi {
  return cliente(provedor);
}

export function clienteEmbeddings(): OpenAi {
  return cliente({ nome: "gemini", baseURL: GEMINI_BASE_URL, modelo: EMBEDDING_MODEL });
}
