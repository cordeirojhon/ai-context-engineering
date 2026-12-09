// No modo stream a resposta chega aos pedaços e começa pela tag de categoria ([RESPONDIDO]...),
// que é um sinal para o sistema, não texto para o usuário. O filtro segura o começo da resposta
// até passar da tag e repassa o resto sem alteração. concluir() libera o que ainda estiver retido
// (resposta curta e sem tag).
const TAG = /^\s*\[(RESPONDIDO|NAO_ENCONTRADO|RECUSADO|ENCAMINHADO)\]\s*/;

export function filtroDeTag(escrever: (texto: string) => void) {
    let inicio = '';
    let liberado = false;
    const liberar = () => {
        liberado = true;
        if (inicio) escrever(inicio.replace(TAG, ''));
    };
    return {
        receber(trecho: string) {
            if (liberado) return escrever(trecho);
            inicio += trecho;
            // A tag tem no máximo 16 caracteres: com 24 caracteres, ou com texto depois do "]", já dá para decidir.
            if (inicio.length >= 24 || /\]\s*\S/.test(inicio)) liberar();
        },
        concluir() {
            if (!liberado) liberar();
        },
    };
}
