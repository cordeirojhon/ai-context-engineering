import { normalizar } from '../busca/normalizar.ts';

// Perguntas anafóricas ("aquele chamado", "onde eu parei?") não se parecem semanticamente com a
// memória a que se referem: o cosseno fica no patamar de perguntas sem relação nenhuma, e nenhum
// limite de similaridade separa os dois casos (ver docs/memoria.md). Quando o usuário se refere
// explicitamente a uma conversa anterior, a recuperação passa a considerar também os fatos mais
// recentes (ver RepositorioMemoria.buscar).
const PASSADO: RegExp[] = [
    /\b(d|n)?(aquele|aquela|aqueles|aquelas)\b/,
    /\bque (eu )?(abri|fiz|pedi|solicitei|comentei|falei|mencionei|enviei|mandei|importei|configurei)\b/,
    /\b(meu|minha|o meu|a minha) (chamado|protocolo|solicitacao|pedido|onboarding|progresso|duvida)\b/,
    /\b(da|na) (ultima|outra) (vez|conversa|sessao)\b/,
    /\b(anteriormente|conversa anterior|sessao anterior|lembra|lembram|voltando)\b/,
    /\b(onde|ponto|etapa|passo)\b.*\b(parei|tinha parado|estava)\b/,
    /\b(alguma )?novidade\b/,
    /\b(andamento|status) d[oa] (meu|minha)\b/,
];

// Continuação da conversa: a pergunta depende da anterior para fazer sentido ("e no Dashboard?",
// "como corrijo isso?"). Só serve para enriquecer a consulta da busca (ver consultaDeBusca).
const CONTINUACAO: RegExp[] = [
    /^e\b/,
    /\b(isso|isto|esse|essa|esses|essas|nele|nela|neles|nelas|dele|dela|deles|delas)\b/,
    /^(como assim|por que|porque|e agora|e depois|qual o proximo|e o proximo)\b/,
];

export function referenciaAoPassado(pergunta: string): boolean {
    const texto = normalizar(pergunta);
    return PASSADO.some(p => p.test(texto));
}

export function pareceContinuacao(pergunta: string): boolean {
    const texto = normalizar(pergunta).trim();
    return referenciaAoPassado(pergunta) || CONTINUACAO.some(p => p.test(texto)) || texto.split(/\s+/).length <= 4;
}

// Consulta usada na busca da base e da memória. Uma pergunta de continuação ("e como corrijo isso?",
// "por que esse número mudou?") não tem termos suficientes para recuperar o documento certo: a consulta
// recebe o módulo da tela aberta e a pergunta anterior da sessão. Perguntas autossuficientes vão como
// estão. A pergunta enviada ao modelo é sempre a original.
export function consultaDeBusca(pergunta: string, perguntaAnterior?: string, moduloDaTela?: string): string {
    if (!pareceContinuacao(pergunta)) return pergunta;
    return [moduloDaTela && `Módulo ${moduloDaTela}.`, perguntaAnterior, pergunta].filter(Boolean).join('\n');
}
