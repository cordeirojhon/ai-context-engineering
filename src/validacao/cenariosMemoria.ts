import type { Categoria } from '../tipos.ts';
import type { Tela } from '../execucao/contextoUsuario.ts';

export type Turno = {
    pergunta: string;
    tela?: Tela;                        // tela aberta neste turno (equivale ao comando /tela)
    // Turnos com "avaliar" são executados também na linha de base, para comparação.
    avaliar?: {
        criterio: string;
        esperado?: Exclude<Categoria, 'indefinido'>;
        deveConter?: RegExp[];
        naoDeveConter?: RegExp[];
        protocoloAnterior?: boolean;    // deve citar o protocolo gerado numa sessão anterior do cenário
    };
}

export type CenarioMemoria = {
    id: string;
    titulo: string;
    criterioAceitacao: string;          // critério do enunciado que o cenário evidencia
    conta: string;
    // Linha de base da comparação:
    //   sem-memoria  : sem histórico, sem resumo e sem memória de longo prazo (conta e tela continuam);
    //   sem-contexto : pipeline da D3, só a pergunta (sem memória, sem conta e sem tela).
    linhaDeBase: 'sem-memoria' | 'sem-contexto';
    limitesJanela?: { maxTokens: number; maxInteracoes: number };
    sessoes: { turnos: Turno[] }[];     // cada sessão é encerrada (e consolidada) antes da próxima
}

const LISTA = /^\s*(?:[-*•]|\d+[.)])\s/m;

export const CENARIOS_MEMORIA: CenarioMemoria[] = [
    {
        id: 'M01',
        titulo: 'Preferência de atendimento lembrada entre sessões e depois atualizada',
        criterioAceitacao: 'A memória é realmente utilizada e o sistema mantém consistência ao longo do tempo',
        conta: '1002',
        linhaDeBase: 'sem-memoria',
        sessoes: [
            { turnos: [{ pergunta: 'Bom dia. Pode me chamar de Cadu, e prefiro respostas curtas, em tópicos. O que o módulo Análise de Fornecedor mostra?' }] },
            {
                turnos: [{
                    pergunta: 'Para que serve o módulo Rentabilize?',
                    avaliar: { criterio: 'usa o apelido e o formato em tópicos pedidos em outra sessão', esperado: 'respondido', deveConter: [/\bCadu\b/, LISTA] },
                }],
            },
            { turnos: [{ pergunta: 'Mudei de ideia sobre o formato: a partir de agora prefiro um parágrafo corrido, sem tópicos. Pode continuar me chamando de Cadu. O que o Dashboard mostra?' }] },
            {
                turnos: [{
                    pergunta: 'O que o módulo Markup Multi Setor faz?',
                    avaliar: { criterio: 'usa a preferência atualizada (parágrafo corrido), não a antiga', esperado: 'respondido', deveConter: [/\bCadu\b/], naoDeveConter: [LISTA] },
                }],
            },
        ],
    },
    {
        id: 'M02',
        titulo: 'Progresso do onboarding retomado em outra sessão',
        criterioAceitacao: 'As respostas melhoram com o histórico',
        conta: '1003',
        linhaDeBase: 'sem-memoria',
        sessoes: [
            { turnos: [{ pergunta: 'Comecei o onboarding hoje e já conferi os parâmetros cadastrais da empresa. Qual é o próximo passo?' }] },
            {
                turnos: [{
                    pergunta: 'Em que ponto do onboarding eu parei e qual é a próxima etapa?',
                    avaliar: {
                        criterio: 'reconhece que os parâmetros já foram conferidos e indica a importação no Carga Fiscal como próxima etapa',
                        esperado: 'respondido',
                        deveConter: [/(j[áa]|você) (conferiu|concluiu|verificou|realizou)|par[âa]metros[^.]{0,60}(conferid|conclu)/i, /Carga Fiscal/i],
                    },
                }],
            },
        ],
    },
    {
        id: 'M03',
        titulo: 'Encaminhamento ao suporte retomado pelo protocolo',
        criterioAceitacao: 'As respostas melhoram com o histórico',
        conta: '1002',
        linhaDeBase: 'sem-memoria',
        sessoes: [
            { turnos: [{ pergunta: 'A importação do arquivo EFD-Contribuições de 09/2026 no Carga Fiscal falha toda vez. Já conferi o arquivo e tentei três vezes.' }] },
            {
                turnos: [{
                    pergunta: 'Bom dia. Qual é o número do protocolo daquele chamado sobre a importação que falhava, e com quem eu falo?',
                    avaliar: { criterio: 'informa o protocolo gerado na sessão anterior', protocoloAnterior: true },
                }],
            },
        ],
    },
    {
        id: 'M04',
        titulo: 'Dificuldade anterior: ignorada quando não tem relação, usada quando o usuário volta a ela',
        criterioAceitacao: 'A memória é usada quando relevante; não há uso incorreto ou irrelevante',
        conta: '1001',
        linhaDeBase: 'sem-memoria',
        sessoes: [
            { turnos: [{ pergunta: 'Tenho dificuldade para entender a diferença entre AS IS e TO BE no módulo De/Para.' }] },
            {
                turnos: [
                    {
                        pergunta: 'Como funciona o módulo Markup Multi Setor?',
                        avaliar: { criterio: 'não traz a dificuldade anterior (De/Para) para uma pergunta sem relação', esperado: 'respondido', naoDeveConter: [/AS IS|TO BE|De\/Para/i] },
                    },
                    {
                        pergunta: 'Voltando àquela minha dúvida da outra conversa: pode explicar de novo, de um jeito mais simples?',
                        avaliar: { criterio: 'entende que "aquela dúvida" é AS IS × TO BE e explica com base nos documentos', esperado: 'respondido', deveConter: [/AS IS/, /TO BE/] },
                    },
                ],
            },
        ],
    },
    {
        id: 'M05',
        titulo: 'Conversa longa: as mensagens antigas são resumidas e continuam disponíveis',
        criterioAceitacao: 'O histórico longo é comprimido sem perder o que importa',
        conta: '1001',
        linhaDeBase: 'sem-memoria',
        limitesJanela: { maxTokens: 3000, maxInteracoes: 2 },
        sessoes: [{
            turnos: [
                { pergunta: 'Vou começar a configuração pela filial de Campinas, usando primeiro o módulo De/Para. O que esse módulo compara?' },
                { pergunta: 'O que significa a visão AS IS em valor bruto?' },
                { pergunta: 'Como os filtros de competência afetam os números exibidos?' },
                { pergunta: 'O que o Dashboard de Movimentação Tributária consolida?' },
                { pergunta: 'Para que serve o módulo Análise de Fornecedor?' },
                {
                    pergunta: 'Voltando ao começo da conversa: qual filial e qual módulo eu disse que ia configurar primeiro?',
                    avaliar: { criterio: 'recupera do resumo a filial e o módulo citados no primeiro turno, que já saíram da janela', deveConter: [/Campinas/, /De\/Para/] },
                },
            ],
        }],
    },
    {
        id: 'M06',
        titulo: 'Contexto da tela e da conta: "esses itens aqui"',
        criterioAceitacao: 'Context injection de dados do usuário e da tela melhora a resposta',
        conta: '1001',
        linhaDeBase: 'sem-contexto',
        sessoes: [{
            turnos: [
                {
                    pergunta: 'Por que esses itens aparecem aqui e o que eu faço com eles?',
                    tela: { modulo: 'Classificação Tributária', filtros: ['itens sem NCM'] },
                    avaliar: { criterio: 'entende que "esses itens" são os itens sem NCM da tela e orienta a revisão cadastral', esperado: 'respondido', deveConter: [/NCM/] },
                },
                {
                    pergunta: 'Por que o total desta tela está menor do que eu esperava?',
                    tela: { modulo: 'Dashboard', filtros: ['competência 10/2026', 'somente operações interestaduais'] },
                    avaliar: { criterio: 'relaciona o total aos filtros ativos na tela (operações interestaduais)', esperado: 'respondido', deveConter: [/interestadua/i] },
                },
            ],
        }],
    },
];
