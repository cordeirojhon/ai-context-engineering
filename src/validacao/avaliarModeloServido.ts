import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { asyncBufferFromFile, parquetReadObjects } from 'hyparquet';

// Reavalia o modelo fine-tuned COMO ELE É SERVIDO (Ollama, GGUF Q8_0, LoRA fundido na base fp16)
// nos mesmos 50 exemplos e nas mesmas condições da avaliação da D4:
//   - system prompt do treino e pergunta no formato "[Categoria: ... | Contexto: ...]\n<pergunta>";
//   - geração gulosa (temperature 0) com no máximo 220 tokens novos.
// As métricas da D4 foram medidas com o adaptador sobre a base em 4 bits (NF4), um modelo
// numericamente diferente do servido (ver a célula [5] de fine-tuning/converter_para_ollama.ipynb).
//
// Saída: fine-tuning/avaliacao_btax_50_ollama.csv, no formato de avaliacao_btax_50.csv
// (resposta_base é a da D4; resposta_tuned é a do modelo servido; resposta_tuned_d4 fica para
// comparação). As métricas saem da mesma fórmula da D4:
//   python3 fine-tuning/recalcular_metricas.py --arquivo fine-tuning/avaliacao_btax_50_ollama.csv
const { values: args } = parseArgs({
    options: {
        modelo: { type: 'string', default: process.env.OLLAMA_MODEL ?? 'btax-qwen-ft' },
        url: { type: 'string', default: 'http://localhost:11434' },
        saida: { type: 'string', default: 'fine-tuning/avaliacao_btax_50_ollama.csv' },
    },
});

// Idêntico à célula [2] do notebook da D4.
const SYSTEM_PROMPT =
    'Você é o assistente virtual da Btax, plataforma B2B SaaS de inteligência tributária. ' +
    'Responda de forma clara, objetiva e consultiva sobre os módulos da plataforma, ' +
    'explique como parâmetros cadastrais e de importação influenciam os dados sem inventar ' +
    'regras fiscais não informadas e guie o usuário passo a passo quando solicitado.';

type Exemplo = { id: string; categoria: string; contexto_plataforma: string; pergunta: string; resposta_esperada: string };

const exemplos = (await parquetReadObjects({ file: await asyncBufferFromFile('fine-tuning/btax_dataset.parquet') })) as Exemplo[];
const d4 = new Map(lerCsv(readFileSync('fine-tuning/avaliacao_btax_50.csv', 'utf-8')).map(r => [r.id, r]));

// Reprodutibilidade: com o modelo já aquecido, o estado que o runner do Ollama acumula entre
// requisições muda alguns empates de token, e cerca de metade das respostas varia de uma execução
// para outra mesmo com temperature 0. Partindo do modelo recém-carregado, as 50 respostas se
// repetem exatamente. Por isso o modelo é descarregado antes de começar.
await fetch(`${args.url}/api/generate`, { method: 'POST', body: JSON.stringify({ model: args.modelo, keep_alive: 0 }) });
for (let i = 0; i < 50; i++) {
    const ps = await (await fetch(`${args.url}/api/ps`)).json() as { models: { name: string }[] };
    if (!ps.models.some(m => m.name.startsWith(args.modelo!))) break;
    await new Promise(r => setTimeout(r, 200));
}

const info = await (await fetch(`${args.url}/api/show`, { method: 'POST', body: JSON.stringify({ model: args.modelo }) })).json() as { details?: { quantization_level?: string } };
console.log(`Modelo: ${args.modelo} (${info.details?.quantization_level ?? '?'}) | ${exemplos.length} exemplos | temperature 0, até 220 tokens\n`);

const linhas: Record<string, string>[] = [];
let truncadas = 0;
for (const e of exemplos) {
    const inicio = Date.now();
    const r = await fetch(`${args.url}/api/chat`, {
        method: 'POST',
        body: JSON.stringify({
            model: args.modelo,
            stream: false,
            messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: `[Categoria: ${e.categoria} | Contexto: ${e.contexto_plataforma}]\n${e.pergunta}` },
            ],
            options: { temperature: 0, num_predict: 220 },
        }),
    });
    if (!r.ok) throw new Error(`Ollama respondeu ${r.status}: ${await r.text()}`);
    const corpo = await r.json() as { message: { content: string }; done_reason?: string };
    if (corpo.done_reason === 'length') truncadas++;
    const original = d4.get(e.id);
    if (!original) throw new Error(`${e.id} não está em avaliacao_btax_50.csv`);
    linhas.push({
        id: e.id,
        categoria: e.categoria,
        pergunta: e.pergunta,
        resposta_esperada: e.resposta_esperada,
        resposta_base: original.resposta_base,
        resposta_tuned: corpo.message.content.trim(),
        resposta_tuned_d4: original.resposta_tuned,
    });
    console.log(`${e.id}  ${((Date.now() - inicio) / 1000).toFixed(1)} s${corpo.done_reason === 'length' ? '  (cortada em 220 tokens)' : ''}`);
}

writeFileSync(args.saida, escreverCsv(linhas));
console.log(`\n${linhas.length} respostas em ${args.saida} (${truncadas} cortadas no limite de 220 tokens).`);
console.log(`Métricas: python3 fine-tuning/recalcular_metricas.py --arquivo ${args.saida}`);

// CSV (RFC 4180): campos entre aspas podem ter vírgulas, quebras de linha e aspas duplicadas.
function lerCsv(texto: string): Record<string, string>[] {
    const registros: string[][] = [];
    let campo = '', registro: string[] = [], aspas = false;
    for (let i = 0; i < texto.length; i++) {
        const c = texto[i];
        if (aspas) {
            if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
            else if (c === '"') aspas = false;
            else campo += c;
        } else if (c === '"') aspas = true;
        else if (c === ',') { registro.push(campo); campo = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && texto[i + 1] === '\n') i++;
            registro.push(campo); campo = '';
            if (registro.some(v => v !== '')) registros.push(registro);
            registro = [];
        } else campo += c;
    }
    if (campo || registro.length) { registro.push(campo); registros.push(registro); }
    const [cabecalho, ...dados] = registros;
    return dados.map(r => Object.fromEntries(cabecalho.map((k, j) => [k, r[j] ?? ''])));
}

function escreverCsv(linhas: Record<string, string>[]): string {
    const colunas = Object.keys(linhas[0]);
    const celula = (v: string) => /[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
    return [colunas.join(','), ...linhas.map(l => colunas.map(c => celula(l[c])).join(','))].join('\n') + '\n';
}
