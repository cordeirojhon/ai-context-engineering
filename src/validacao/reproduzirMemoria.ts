import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

// Comparação com × sem memória, reproduzível:
//   npm run memoria:gravar      chama a API, grava as respostas em tests/fixtures/memoria.json e a evidência em outputs/memoria/;
//   npm run memoria:reproduzir  NÃO chama a API: reexecuta a partir das fixtures e compara com outputs/memoria/.
// As fixtures ficam separadas das da validação: "validar:gravar" recomeça as suas do zero e não pode apagar estas.
// O relógio é fixo (FIXED_NOW): datas nas memórias e protocolos entram nos prompts e precisam ser iguais no replay.
const { values: args } = parseArgs({ options: { gravar: { type: 'boolean', default: false } } });

const FIXTURES = 'tests/fixtures/memoria.json';
const EVIDENCIA = 'outputs/memoria';
const tmp = mkdtempSync(join(tmpdir(), 'btax-memoria-reproducao-'));
const saida = args.gravar ? EVIDENCIA : tmp;

if (args.gravar) {
    if (!process.env.GOOGLE_API_KEY) falhar('GOOGLE_API_KEY não definida: a gravação chama a API.');
    rmSync(FIXTURES, { force: true });
} else if (!existsSync(FIXTURES)) {
    falhar(`${FIXTURES} não existe. Grave com "npm run memoria:gravar" (requer GOOGLE_API_KEY).`);
}

console.log(`Modo: ${args.gravar ? 'GRAVAÇÃO (chama a API)' : 'REPRODUÇÃO (sem API, a partir das fixtures)'}\n`);
const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/validacao/compararMemoria.ts', '--saida', saida], {
    stdio: 'inherit',
    env: {
        ...process.env,
        LLM_MODE: args.gravar ? 'record' : 'replay',
        LLM_FIXTURES: FIXTURES,
        FIXED_NOW: '2026-12-09T12:00:00.000Z',
        CHAT_PROVIDER: 'gemini',
        CHAT_MODEL: 'gemini-3.1-flash-lite',
        AUDITOR_MODEL: 'gemini-3.1-flash-lite',
        EMBEDDING_MODEL: 'gemini-embedding-001',
        TEMPERATURE: '0',
        MAX_INTERACTIONS: '10',
        MAX_HISTORY_TOKENS: '3000',
    },
});
if (r.status !== 0) falhar(`a comparação terminou com código ${r.status}${r.status === 2 ? ' (interrompida: a evidência está INCOMPLETA, grave novamente)' : ''}.`);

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
