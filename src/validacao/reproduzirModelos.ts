import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

// Comparação de modelos (Gemini x Qwen-FT, pipeline x sozinho), reproduzível:
//   npm run modelos:gravar      chama o Gemini e o Ollama, grava tests/fixtures/modelos.json e outputs/modelos/;
//   npm run modelos:gravar -- --continuar   retoma uma gravação interrompida sem refazer o que já foi gravado;
//   npm run modelos:reproduzir  NÃO chama API nem Ollama: reexecuta das fixtures e compara com outputs/modelos/.
// O replay não precisa do Ollama nem da chave: roda no CI como as outras reproduções.
const { values: args } = parseArgs({ options: { gravar: { type: 'boolean', default: false }, continuar: { type: 'boolean', default: false } } });

const FIXTURES = 'tests/fixtures/modelos.json';
const EVIDENCIA = 'outputs/modelos';
const tmp = mkdtempSync(join(tmpdir(), 'btax-modelos-reproducao-'));
const saida = args.gravar ? EVIDENCIA : tmp;

if (args.gravar) {
    if (!process.env.GOOGLE_API_KEY) falhar('GOOGLE_API_KEY não definida: a gravação chama a API.');
    if (!args.continuar) rmSync(FIXTURES, { force: true }); // do zero: fixtures antigas não podem mascarar mudanças de prompt
} else if (!existsSync(FIXTURES)) {
    falhar(`${FIXTURES} não existe. Grave com "npm run modelos:gravar" (requer GOOGLE_API_KEY e o Ollama com btax-qwen-ft).`);
}

console.log(`Modo: ${args.gravar ? `GRAVAÇÃO (chama o Gemini e o Ollama${args.continuar ? ', retomando' : ''})` : 'REPRODUÇÃO (sem API, a partir das fixtures)'}\n`);
const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/validacao/compararModelos.ts', '--saida', saida], {
    stdio: 'inherit',
    env: {
        ...process.env,
        LLM_MODE: args.gravar ? 'record' : 'replay',
        LLM_FIXTURES: FIXTURES,
        LLM_CONTINUAR: args.continuar ? '1' : '0',
        FIXED_NOW: '2026-12-10T12:00:00.000Z',
        CHAT_PROVIDER: 'gemini',
        CHAT_MODEL: 'gemini-3.1-flash-lite',
        OLLAMA_MODEL: 'btax-qwen-ft',
        AUDITOR_MODEL: 'gemini-3.1-flash-lite',
        JUIZ_MODEL: 'gemini-3.5-flash-lite',
        EMBEDDING_MODEL: 'gemini-embedding-001',
        TEMPERATURE: '0',
    },
});
if (r.status !== 0) falhar(`a comparação terminou com código ${r.status}${r.status === 2 ? ' (interrompida: a evidência está INCOMPLETA; retome com "npm run modelos:gravar -- --continuar")' : ''}.`);

if (args.gravar) {
    console.log(`\nFixtures gravadas em ${FIXTURES} e evidência em ${EVIDENCIA}/. Versione os dois juntos.`);
} else {
    const esperado = readFileSync(join(EVIDENCIA, 'resultados.json'), 'utf-8');
    const obtido = readFileSync(join(tmp, 'resultados.json'), 'utf-8');
    if (esperado !== obtido) falhar(`a reprodução DIVERGE de ${EVIDENCIA}/resultados.json.`);
    console.log(`\n✅ Reprodução idêntica à evidência versionada (${EVIDENCIA}/resultados.json).`);
}
rmSync(tmp, { recursive: true, force: true });

function falhar(msg: string): never {
    console.error(`\n❌ ${msg}`);
    rmSync(tmp, { recursive: true, force: true });
    process.exit(1);
}
