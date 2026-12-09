import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG } from '../config.ts';

// Converte o material real da Btax (dados/btax/) na pasta de documentos que a ingestão percorre.
//   - btax_rag_knowledge_base.json: cada entrada vira um .md (título, seção pelo módulo, conteúdo e
//     palavras-chave), agrupado por categoria. As palavras-chave ficam no texto para alimentar a parte
//     lexical da busca híbrida.
//   - documentacao-de-produto-e-visao-de-ia.md: entram só as seções 1 a 3 (problema, módulos e
//     parâmetros), que são conhecimento de produto voltado ao usuário. As seções 4 e 5 descrevem o
//     roadmap de IA e diretrizes para agentes de desenvolvimento: não são conteúdo de atendimento.
// A pasta de saída é regenerada do zero, para que um item removido do JSON saia também da base.
// Uso: npm run base:converter
const ORIGEM = 'dados/btax';
const DESTINO = join(CONFIG.diretorioBase, 'btax');

type Entrada = {
    id: string;
    categoria: string;
    modulo: string;
    titulo: string;
    conteudo: string;
    palavras_chave: string[];
};

const PASTAS: Record<string, string> = {
    visao_geral: 'visao-geral',
    modulo: 'modulos',
    dados_e_parametros: 'dados-e-parametros',
    guia_onboarding: 'onboarding',
    guardrails_e_suporte: 'suporte',
};

const entradas = JSON.parse(readFileSync(join(ORIGEM, 'btax_rag_knowledge_base.json'), 'utf-8')) as Entrada[];

rmSync(DESTINO, { recursive: true, force: true });
const gerados: string[] = [];

for (const e of entradas) {
    const pasta = PASTAS[e.categoria];
    if (!pasta) throw new Error(`${e.id}: categoria desconhecida "${e.categoria}"`);
    const arquivo = join(DESTINO, pasta, `${e.id.toLowerCase()}-${slug(e.modulo)}.md`);
    const md = [
        `# ${e.titulo}`,
        '',
        `## ${e.modulo}`,
        '',
        e.conteudo.trim(),
        '',
        `Palavras-chave: ${e.palavras_chave.join(', ')}.`,
        '',
    ].join('\n');
    escrever(arquivo, md);
}

// Documento de produto: do cabeçalho "## 1." até antes do "## 4.".
const produto = readFileSync(join(ORIGEM, 'documentacao-de-produto-e-visao-de-ia.md'), 'utf-8').replace(/\r\n?/g, '\n');
const inicio = produto.search(/^## 1\./m);
const fim = produto.search(/^## 4\./m);
if (inicio === -1 || fim === -1 || fim < inicio) throw new Error('documentação de produto: seções 1 a 3 não encontradas');
const corpo = produto.slice(inicio, fim)
    .replace(/^---\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
escrever(join(DESTINO, 'produto', 'documentacao-de-produto.md'), `# Btax — Documentação de Produto e Módulos\n\n${corpo}\n`);

console.log(`${gerados.length} documentos gerados em ${DESTINO}:`);
for (const g of gerados) console.log(`  ${g}`);

function escrever(caminho: string, conteudo: string) {
    mkdirSync(join(caminho, '..'), { recursive: true });
    writeFileSync(caminho, conteudo);
    gerados.push(caminho);
}

function slug(texto: string): string {
    return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
