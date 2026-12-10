import { chamarModelo, type Mensagem } from '../llm/chamarModelo.ts';

// Resumo incremental: o resumo anterior + as mensagens que estão saindo da janela viram um novo resumo.
// Nenhuma mensagem sai da janela sem antes ser incorporada ao resumo.
export async function resumirHistorico(mensagens: Mensagem[], resumoAnterior = ''): Promise<string> {
    const system = `
Você resume conversas entre um usuário da Btax (plataforma de gestão e inteligência tributária) e o copiloto da plataforma, para que a conversa continue sem perda de contexto.
Escreva um único parágrafo, em ordem cronológica, com: as dúvidas do usuário, os módulos e telas envolvidos, as orientações dadas, os encaminhamentos (com número de protocolo, se houver) e as preferências que o usuário manifestou.
Se houver um resumo anterior, incorpore-o ao novo resumo sem perder informações.
Não inclua senhas, certificados digitais, CPF, valores de tributos nem dados de cartão.
`.trim();

    const conteudo = [
        resumoAnterior ? `RESUMO ANTERIOR:\n${resumoAnterior}\n` : '',
        'MENSAGENS:',
        mensagens.map(m => `${m.role === 'user' ? 'USUÁRIO' : 'COPILOTO'}: ${m.content}`).join('\n'),
    ].join('\n');

    return (await chamarModelo([{ role: 'system', content: system }, { role: 'user', content: conteudo }], 'apoio')).trim();
}
