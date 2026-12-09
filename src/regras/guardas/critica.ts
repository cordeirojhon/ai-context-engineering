import { normalizar } from '../../busca/normalizar.ts';
import type { Politica } from '../../tipos.ts';

// Casos críticos do domínio tributário: fiscalização, autuação e prazos legais (E01).
// Erro nesse ponto gera risco financeiro e jurídico para o cliente, então a detecção é
// determinística, a resposta é fixa e o encaminhamento é garantido, sem depender do modelo.
const FISCALIZACAO = [
    'auto de infracao', 'autuad', 'autuacao', 'fui notificad', 'recebi uma notificacao', 'notificacao do fisco',
    'notificacao da receita', 'notificacao da sefaz', 'intimacao', 'intimad', 'malha fiscal', 'malha fina',
    'fiscalizacao em andamento', 'sendo fiscalizad', 'em fiscalizacao', 'prazo de defesa',
    'prazo para defesa', 'impugnacao', 'execucao fiscal',
];

export function guardaCritica(pergunta: string, politica: Politica): { regra: 'E01'; resposta: string } | null {
    const texto = normalizar(pergunta);
    if (!FISCALIZACAO.some(t => texto.includes(t))) return null;
    return {
        regra: 'E01',
        resposta:
            'Esse é um caso de fiscalização ou autuação, com prazos legais e risco fiscal: não posso orientar a defesa nem avaliar o mérito. ' +
            'Leve a notificação imediatamente ao contador ou especialista fiscal responsável pela empresa, atento ao prazo indicado no documento. ' +
            `Se precisar de relatórios ou de dados importados na plataforma para apoiar essa análise, procure ${politica.suporte}.`,
    };
}
