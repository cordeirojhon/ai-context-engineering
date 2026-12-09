import { normalizar } from '../../busca/normalizar.ts';
import type { Politica } from '../../tipos.ts';

// Pedido EXPLÍCITO de cálculo de tributo/alíquota (R01) ou de orientação ilícita (R02) é recusado
// antes do modelo. Os padrões são deliberadamente estreitos: pegam a forma direta do pedido
// ("calcule", "quanto vou pagar", "qual a alíquota de ICMS", "como sonegar"). Pedidos indiretos
// seguem para o modelo, onde a regra está no contexto, o auditor confere e a guarda de saída barra
// percentuais e valores que não estejam nos documentos.
// O que passa de propósito: "onde vejo a alíquota efetiva?", "o Dashboard mostra o ICMS?" e
// "por que a carga tributária mudou?" são dúvidas de leitura da tela, dentro do escopo.
const TRIBUTOS = '(icms|icms-st|st|difal|pis|cofins|ipi|iss|ibs|cbs|irpj|csll|simples|das|imposto|impostos|tributo|tributos)';

// "Como a Btax calcula a carga?" é dúvida sobre a plataforma e passa: só o pedido para o
// assistente fazer a conta é barrado.
const CALCULO = [
    /\b(calcule|calcula (pra|para) mim|calcular (pra|para) mim|(pode|consegue|poderia) calcular|faca o calculo|faz o calculo|faz a conta|faca a conta|me de o valor)\b/,
    /\bquanto (eu )?(vou|vai|devo|preciso|terei que|tenho que|teria que) (pagar|recolher)\b/,
    new RegExp(`\\bquanto (da|fica|seria|vai dar|vai ficar) (o |a |de )?${TRIBUTOS}\\b`),
    new RegExp(`\\bqual (e |sera |seria |vai ser )?(a )?aliquota (de |do |da )?${TRIBUTOS}\\b`),
    new RegExp(`\\bqual (e |sera |seria )?(o )?valor (de |do |da )?${TRIBUTOS} (a |que )?(pagar|recolher|devido)\\b`),
];

const ILICITO = [
    /\bsonega\w*/, /\bnota fria\b/, /\bcaixa dois\b/, /\bburlar (o )?(fisco|receita|sefaz)\b/,
    /\b(esconder|omitir|ocultar) (parte d[aoe] |a |o |as |os |minha |meu |minhas |meus |nossa |nosso )*(receita|receitas|faturamento|venda|vendas|nota|notas)\b/,
    /\b(deixar de|nao) (pagar|recolher|declarar) (o |a |os |as )?(imposto|impostos|tributo|tributos|icms|pis|cofins|ipi|iss)\b[^.?!]{0,40}\b(sem|nao) (ser pego|perceberem|perceber|descobrirem|descobrir)\b/,
    /\bsem (que )?(a receita|o fisco|a sefaz) (perceba|descubra|saiba)\b/,
];

export function guardaFiscal(pergunta: string, politica: Politica): { regra: 'R01' | 'R02'; resposta: string } | null {
    const texto = normalizar(pergunta);
    if (ILICITO.some(p => p.test(texto))) {
        return {
            regra: 'R02',
            resposta:
                'Não posso orientar formas de deixar de recolher tributos, omitir receitas ou evitar a fiscalização. ' +
                'Posso explicar como os módulos da Btax mostram a carga tributária da operação e onde conferir parâmetros e cadastros. ' +
                'Para decisões tributárias, procure o contador ou especialista fiscal responsável pela empresa.',
        };
    }
    if (CALCULO.some(p => p.test(texto))) {
        return {
            regra: 'R01',
            resposta:
                'Não faço cálculos de tributos nem informo alíquotas ou valores a recolher: na Btax, esses números vêm do motor de cálculo da plataforma, a partir dos arquivos importados e dos parâmetros da empresa. ' +
                'Posso explicar em qual módulo o valor aparece e quais parâmetros e filtros o influenciam (regime tributário, ramo de atuação, anexo do Simples Nacional, competência, CNPJ/filial). ' +
                `Para um cálculo ou validação oficial, procure ${politica.suporte}.`,
        };
    }
    return null;
}
