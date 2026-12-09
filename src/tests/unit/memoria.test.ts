import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RepositorioMemoria } from '../../memoria/repositorioMemoria.ts';
import { RepositorioConversas } from '../../memoria/repositorioConversas.ts';
import { interpretarOperacoes } from '../../memoria/consolidarSessao.ts';
import { consultaDeBusca, pareceContinuacao, referenciaAoPassado } from '../../memoria/referenciaAoPassado.ts';
import { PARAMETROS_MEMORIA } from '../../memoria/parametros.ts';
import { renderizarMemoria } from '../../execucao/contexto.ts';

const novoBanco = () => join(mkdtempSync(join(tmpdir(), 'btax-unit-')), 'teste.db');

// Vetor unitário com cosseno controlado em relação a CONSULTA = [1, 0]: cos(vetor(c), CONSULTA) = c.
const CONSULTA = [1, 0];
const vetor = (c: number) => [c, Math.sqrt(1 - c ** 2)];

test('preferências entram sempre, mesmo sem similaridade com a pergunta', () => {
    const repo = new RepositorioMemoria(novoBanco());
    repo.adicionar('1001', 'preferencia', 'Prefere respostas em tópicos curtos.', vetor(0.1), 's1');
    assert.deepEqual(repo.buscar('1001', CONSULTA).map(m => m.conteudo), ['Prefere respostas em tópicos curtos.']);
});

test('fatos só entram com cosseno >= minScore', () => {
    const repo = new RepositorioMemoria(novoBanco());
    const { minScore } = PARAMETROS_MEMORIA;
    repo.adicionar('1001', 'progresso', 'relevante', vetor(minScore + 0.01), 's1');
    repo.adicionar('1001', 'progresso', 'irrelevante', vetor(minScore - 0.01), 's1');
    assert.deepEqual(repo.buscar('1001', CONSULTA).map(m => m.conteudo), ['relevante']);
});

test('no máximo topK fatos, ordenados por relevância', () => {
    const repo = new RepositorioMemoria(novoBanco());
    [0.70, 0.95, 0.80, 0.90].forEach((c, i) => repo.adicionar('1001', 'dificuldade', `f${i}`, vetor(c), 's1'));
    const r = repo.buscar('1001', CONSULTA);
    assert.equal(r.length, PARAMETROS_MEMORIA.topK);
    assert.deepEqual(r.map(m => m.conteudo), ['f1', 'f3', 'f2']);
});

test('referência ao passado traz os fatos mais recentes mesmo abaixo do limite', () => {
    const repo = new RepositorioMemoria(novoBanco());
    repo.adicionar('1001', 'progresso', 'antigo', vetor(0.3), 's1');
    repo.adicionar('1001', 'progresso', 'recente', vetor(0.3), 's2');
    assert.equal(repo.buscar('1001', CONSULTA).length, 0);
    assert.deepEqual(repo.buscar('1001', CONSULTA, { referenciaPassado: true }).map(m => m.conteudo), ['recente', 'antigo']);
});

test('memórias da sessão atual e de outras contas não são recuperadas', () => {
    const repo = new RepositorioMemoria(novoBanco());
    repo.adicionar('1001', 'progresso', 'desta sessão', vetor(0.99), 'atual');
    repo.adicionar('1002', 'progresso', 'de outra conta', vetor(0.99), 'outra');
    assert.equal(repo.buscar('1001', CONSULTA, { excluirSessao: 'atual' }).length, 0);
});

test('atualizar desativa a versão antiga e mantém o histórico', () => {
    const repo = new RepositorioMemoria(novoBanco());
    const id = repo.adicionar('1001', 'progresso', 'Importou os XMLs de 10/2026.', vetor(0.5), 's1');
    repo.atualizar('1001', id, 'Importou os XMLs e revisou os itens sem NCM.', vetor(0.5), 's2');
    assert.deepEqual(repo.listar('1001').map(m => m.conteudo), ['Importou os XMLs e revisou os itens sem NCM.']);
    assert.equal(repo.listar('1001', true).length, 2);
    assert.equal(repo.atualizar('1002', id, 'outro dono', vetor(0.5), 's3'), null, 'não atualiza memória de outra conta');
});

test('sessão pertence a uma conta: retomada por outra é recusada', () => {
    const repo = new RepositorioConversas(novoBanco());
    repo.abrirSessao('s1', '1001');
    assert.throws(() => repo.abrirSessao('s1', '1002'), /pertence a outra conta/);
    assert.equal(repo.abrirSessao('s1', '1001').conta, '1001');
});

test('consolidação incremental: só mensagens novas ficam pendentes', () => {
    const repo = new RepositorioConversas(novoBanco());
    repo.abrirSessao('s1', '1001');
    repo.salvar('s1', 'user', 'oi', 'modelo');
    const ultima = repo.salvar('s1', 'assistant', '[RESPONDIDO] olá', 'modelo');
    assert.equal(repo.pendentesDeConsolidacao('1001').length, 1);
    repo.marcarConsolidada('s1', ultima);
    assert.equal(repo.pendentesDeConsolidacao('1001').length, 0);
});

test('encaminhamento gera protocolo BTX e auditoria guarda o veredito', () => {
    const repo = new RepositorioConversas(novoBanco());
    repo.abrirSessao('s1', '1001');
    assert.match(repo.encaminhar('s1', '1001', 'E02', 'a importação falhou'), /^BTX-\d{14}-\d{3}$/);
    repo.registrarCritica('s1', 'p', { aprovado: false, violacoes: ['R06'], sugestao: 'citar' }, 'rascunho', 'final');
    const [c] = repo.criticas({ limite: 5, somenteReprovadas: true });
    assert.deepEqual([c.aprovado, c.critica.violacoes, c.final], [false, ['R06'], 'final']);
});

test('extrator: só tipos válidos e ids existentes; JSON inválido não grava nada', () => {
    const ops = interpretarOperacoes(JSON.stringify({
        adicionar: [{ tipo: 'progresso', conteudo: 'ok' }, { tipo: 'aliquota', conteudo: 'tipo inválido' }],
        atualizar: [{ id: 1, conteudo: 'ok' }, { id: 99, conteudo: 'id inexistente' }],
        remover: [1, 99],
    }), new Set([1]));
    assert.deepEqual(ops, { adicionar: [{ tipo: 'progresso', conteudo: 'ok' }], atualizar: [{ id: 1, conteudo: 'ok' }], remover: [1] });
    assert.equal(interpretarOperacoes('não é json', new Set()), null);
});

test('detecção de referência ao passado', () => {
    for (const p of ['Em que ponto do onboarding eu parei?', 'Sobre aquele chamado que eu abri', 'Qual o protocolo daquele chamado?', 'Tem novidade do meu protocolo?', 'Voltando ao que falei antes']) {
        assert.ok(referenciaAoPassado(p), p);
    }
    for (const p of ['O que é o módulo De/Para?', 'Como importo os XMLs?', 'Qual a diferença entre AS IS e TO BE?']) {
        assert.ok(!referenciaAoPassado(p), p);
    }
});

test('consulta de busca: continuação recebe a pergunta anterior e o módulo da tela; pergunta autossuficiente vai como está', () => {
    assert.ok(pareceContinuacao('E como corrijo isso?'));
    assert.ok(!pareceContinuacao('Como o filtro de competência afeta os números do Dashboard?'));
    assert.equal(consultaDeBusca('E como corrijo isso?', 'O que são itens sem NCM?', 'Classificação Tributária'),
        'Módulo Classificação Tributária.\nO que são itens sem NCM?\nE como corrijo isso?');
    const autossuficiente = 'Como o filtro de competência afeta os números do Dashboard?';
    assert.equal(consultaDeBusca(autossuficiente, 'anterior', 'De/Para'), autossuficiente);
});

test('bloco de memória lista as perguntas da sessão em ordem e declara a primeira mensagem', () => {
    const vazia = renderizarMemoria({ longoPrazo: [], perguntas: [], resumo: '' });
    assert.match(vazia, /A mensagem atual é a primeira desta sessão/);
    const longa = renderizarMemoria({ longoPrazo: [], perguntas: Array.from({ length: 12 }, (_, i) => `p${i + 1}`), resumo: 'resumo' });
    assert.match(longa, /^1\. p1$/m, 'a primeira pergunta nunca é omitida');
    assert.match(longa, /perguntas intermediárias omitidas/);
    assert.match(longa, /^12\. p12$/m);
    assert.match(longa, /Resumo do início desta sessão/);
});
