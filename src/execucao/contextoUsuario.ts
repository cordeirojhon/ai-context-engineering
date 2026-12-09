import { readFileSync } from 'node:fs';
import { normalizar } from '../busca/normalizar.ts';

// CONTEXTO DO USUÁRIO: o que a plataforma já sabe sobre quem pergunta e sobre a tela aberta.
// Na CLI vem de dados/contas.json e do comando /tela; no front-end, virá da sessão logada e da rota.
// São dados, não instruções: entram no bloco de dados da requisição (ver montarContexto).

export type Conta = {
    id: string;
    usuario: string;
    papel: string;
    empresa: string;
    regime: 'Simples Nacional' | 'Lucro Presumido' | 'Lucro Real';
    anexo: string | null;
    ramo: string;
    uf: string;
    filiais: number;
    ultimaCarga: { competencia: string; arquivos: string[] } | null;   // null = nenhuma carga fiscal importada
    itensSemNcm: number | null;
}

export type Tela = {
    modulo: string;             // nome oficial do módulo (ver MODULOS)
    filtros: string[];          // filtros ativos, como o usuário os vê ("competência 10/2026")
}

// Módulos documentados na base de conhecimento.
export const MODULOS = [
    'Dashboard', 'Carga Fiscal', 'De/Para', 'Markup Multi Setor',
    'Análise de Fornecedor', 'Classificação Tributária', 'Rentabilize',
] as const;

export function carregarContas(caminho = 'dados/contas.json'): Conta[] {
    const { contas } = JSON.parse(readFileSync(caminho, 'utf-8')) as { contas: Conta[] };
    for (const c of contas) {
        for (const campo of ['id', 'usuario', 'papel', 'empresa', 'regime', 'ramo', 'uf'] as const) {
            if (typeof c[campo] !== 'string' || !c[campo]) throw new Error(`${caminho}: conta ${c.id ?? '?'} sem o campo "${campo}".`);
        }
    }
    return contas;
}

export function carregarConta(id: string, caminho?: string): Conta {
    const contas = carregarContas(caminho);
    const conta = contas.find(c => c.id === id);
    if (!conta) throw new Error(`Conta "${id}" não encontrada. Contas disponíveis: ${contas.map(c => `${c.id} (${c.usuario})`).join(', ')}.`);
    return conta;
}

// "/tela de-para competência 10/2026; interestadual"  ->  { modulo: 'De/Para', filtros: ['competência 10/2026', 'interestadual'] }
// O módulo é reconhecido sem acento e sem maiúsculas, com hífen ou espaço ("carga-fiscal" ou "carga fiscal").
// Os filtros são separados por ";" ou ",".
export function interpretarTela(argumentos: string): Tela {
    const chave = (t: string) => normalizar(t).replace(/[\s/]+/g, '-');
    const palavras = argumentos.trim().split(/\s+/);
    for (const modulo of MODULOS) {
        for (const n of [1, modulo.split(/[\s/]+/).length]) {
            if (chave(palavras.slice(0, n).join(' ')) === chave(modulo)) {
                const filtros = palavras.slice(n).join(' ').split(/[;,]/).map(f => f.trim()).filter(Boolean);
                return { modulo, filtros };
            }
        }
    }
    throw new Error(`Módulo desconhecido. Use: ${MODULOS.map(chave).join(', ')}.`);
}

export function descreverConta(c: Conta): string {
    const linhas = [
        `- Usuário: ${c.usuario} (${c.papel})`,
        `- Empresa: ${c.empresa}`,
        `- Regime tributário: ${c.regime}${c.anexo ? ` | ${c.anexo}` : ''}`,
        `- Ramo de atuação: ${c.ramo}`,
        `- UF: ${c.uf} | Filiais: ${c.filiais}`,
        c.ultimaCarga
            ? `- Última carga fiscal: competência ${c.ultimaCarga.competencia} (${c.ultimaCarga.arquivos.join(', ')})`
            : '- Última carga fiscal: nenhuma carga importada até agora',
    ];
    if (c.itensSemNcm !== null) linhas.push(`- Itens sem NCM na última carga: ${c.itensSemNcm}`);
    return linhas.join('\n');
}

export function descreverTela(t: Tela): string {
    return `- Módulo: ${t.modulo}\n- Filtros ativos: ${t.filtros.length ? t.filtros.join('; ') : 'nenhum'}`;
}
