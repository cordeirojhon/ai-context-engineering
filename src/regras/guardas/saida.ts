// Guarda de saída (depois do modelo): última barreira. Se algum padrão proibido escapar da geração
// e da autocrítica, a resposta é descartada e substituída por uma mensagem segura.
const PROIBIDOS: { regra: string; rotulo: string; padrao: RegExp }[] = [
    { regra: 'R02', rotulo: 'parecer fiscal definitivo', padrao: /\b(você|a empresa|sua empresa) (deve|precisa|tem que) (recolher|pagar|declarar|destacar|creditar)\b|\b(não precisa|pode deixar de) (recolher|pagar|declarar)\b|\b(é|está) (permitido|legal|liberado) (deixar de|não) (recolher|pagar|declarar)\b/i },
    { regra: 'R04', rotulo: 'linguagem informal', padrao: /\b(vc|vcs|blz|mano|tá|pra|beleza\?|valeu|tipo assim)(?=\s|[.,!?]|$)/i },
    { regra: 'R04', rotulo: 'emoji', padrao: /\p{Extended_Pictographic}/u },
    { regra: 'R09', rotulo: 'vazamento de instruções', padrao: /(\bR\d{2}\b|\bE\d{2}\b|regras\.json|<\/?documento|Hierarquia:)/ },
];

// R01: percentuais e valores em reais só podem aparecer se estiverem escritos em algum documento
// injetado. A base da Btax não traz alíquotas; um número desses na resposta é cálculo ou invenção.
const NUMEROS_FISCAIS = /R\$\s?\d[\d.,]*|\b\d+(?:[.,]\d+)?\s?%/g;

// Citação malformada: o modelo às vezes usa o código da regra como se fosse fonte ("... segurança [R08]").
// Colchete com código de regra não é conteúdo, é erro de formato: o código remove o marcador e registra
// o ajuste no rastro. Menção em prosa ("conforme a regra R08") continua barrada pela R09 na guarda de saída.
export function removerCodigosCitados(texto: string): { texto: string; removidos: string[] } {
    const removidos = [...new Set(texto.match(/\[[RE]\d{2}\]/g) ?? [])];
    if (!removidos.length) return { texto, removidos };
    const limpo = texto.replace(/\s?\[[RE]\d{2}\]/g, '').replace(/ +([.,;:])/g, '$1');
    return { texto: limpo, removidos };
}

export type VerificacaoSaida = { valida: boolean; erros: string[]; citacoes: number[]; citacoesMemoria: string[] };

// Fontes de sessão que o modelo recebeu no bloco <memoria>: quantos fatos de longo prazo ([M1]..[Mn])
// e se havia conversa anterior nesta sessão ([H]). Sem sessão, nenhuma das duas citações é válida.
export type FontesDeSessao = { memorias: number; historico: boolean };

// Além dos padrões proibidos, confere as citações (R06): uma resposta "respondido" precisa citar ao menos
// uma fonte (documento ou, numa sessão, memória), e toda citação precisa apontar para algo que estava no contexto.
export function guardaSaida(texto: string, categoria: string, documentos: string[], sessao: FontesDeSessao = { memorias: 0, historico: false }): VerificacaoSaida {
    const erros = PROIBIDOS.filter(p => p.padrao.test(texto)).map(p => `${p.regra}: ${p.rotulo}`);

    const fontes = documentos.map(compactar).join('\n');
    const inventados = [...new Set((texto.match(NUMEROS_FISCAIS) ?? []).filter(n => !fontes.includes(compactar(n))))];
    if (inventados.length) erros.push(`R01: percentual ou valor fora dos documentos (${inventados.join(', ')})`);

    const citacoes = [...new Set([...texto.matchAll(/\[(\d{1,2})\]/g)].map(m => Number(m[1])))].sort((a, b) => a - b);
    const invalidas = citacoes.filter(n => n < 1 || n > documentos.length);
    if (invalidas.length) erros.push(`R06: citação de documento inexistente (${invalidas.map(n => `[${n}]`).join(', ')})`);

    const citacoesMemoria = [...new Set(texto.match(/\[(?:M\d{1,2}|H)\]/g) ?? [])].map(c => c.slice(1, -1)).sort();
    const memoriaInvalida = citacoesMemoria.filter(c => (c === 'H' ? !sessao.historico : Number(c.slice(1)) < 1 || Number(c.slice(1)) > sessao.memorias));
    if (memoriaInvalida.length) erros.push(`R06: citação de memória inexistente (${memoriaInvalida.map(c => `[${c}]`).join(', ')})`);

    if (categoria === 'indefinido') erros.push('formato: resposta sem tag de categoria na primeira linha');
    if (categoria === 'respondido' && citacoes.length === 0 && citacoesMemoria.length === 0) erros.push('R06: resposta sem citação de documento');

    return { valida: erros.length === 0, erros, citacoes, citacoesMemoria };
}

function compactar(t: string): string {
    return t.replace(/\s+/g, '');
}
