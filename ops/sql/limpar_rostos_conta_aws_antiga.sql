-- Limpeza dos rostos que apontam para a conta AWS antiga (troca de conta em 2026-11-30).
-- Rodar no DBeaver, conectado ao banco `scpi` da VM de produção.
--
-- POR QUE: a conta AWS mudou e nada foi migrado (sem acesso à conta antiga). As
-- linhas ATIVAS de Colecao_Rostos continuam com o FaceId e o caminho S3 velhos,
-- que não existem na coleção/bucket novos. Enquanto elas estiverem lá:
--   - /alunos/status-angulos-face devolve `completo=true`, então o app não pede
--     recadastro, e o aluno some da lista "sem biometria" do portal;
--   - a câmera não reconhece o aluno (coleção nova vazia) -> falta silenciosa;
--   - a foto do perfil vira URL presigned para objeto inexistente;
--   - o dossiê LGPD sai sem as fotos (get_object falha e só loga).
--
-- POR QUE DELETE e não revogar pela API: DELETE /aluno/biometria grava evento
-- "revogacao" na trilha LGPD — o aluno NÃO revogou nada. E marcar revogado_em à
-- mão faria o dossiê mostrar uma revogação que não aconteceu. Apagar só a linha
-- de Colecao_Rostos deixa a trilha ConsentimentosLGPD intacta (o aceite vale).
--
-- Linhas já revogadas (revogado_em preenchido) ficam: não apontam para nada na
-- AWS (face_id e s3_path já são NULL) e guardam o histórico da revogação.
--
-- CORTE: upsert_rosto atualiza consentimento_data a cada cadastro; data_indexacao
-- NÃO muda no upsert, então não serve de corte. O corte abaixo tem que ser o
-- instante em que a produção passou a usar a conta nova — linha cadastrada DEPOIS
-- disso já é da conta nova e não pode ser apagada. Conferir antes de rodar; ele
-- aparece três vezes neste arquivo.

-- 1) Prévia: o que vai ser apagado, por aluno.
SELECT a.ra,
       u.nome,
       count(*)                     AS angulos_ativos,
       min(cr.consentimento_data)   AS cadastro_mais_antigo,
       max(cr.consentimento_data)   AS cadastro_mais_recente
  FROM Colecao_Rostos cr
  JOIN Alunos   a ON a.aluno_id   = cr.aluno_id
  JOIN Usuarios u ON u.usuario_id = a.usuario_id
 WHERE cr.revogado_em IS NULL
   AND (cr.consentimento_data IS NULL
        OR cr.consentimento_data < TIMESTAMPTZ '2026-11-30 00:00:00-03')
 GROUP BY a.ra, u.nome
 ORDER BY u.nome;

-- 2) Conferência: linhas ativas DEPOIS do corte (devem ser da conta nova).
--    Se aparecer algo aqui que você sabe ser da conta antiga, o corte está errado.
SELECT count(*) AS ativos_depois_do_corte
  FROM Colecao_Rostos
 WHERE revogado_em IS NULL
   AND consentimento_data >= TIMESTAMPTZ '2026-11-30 00:00:00-03';

-- 3) Apagar. Roda em transação e termina em ROLLBACK de propósito:
--    confira o número do DELETE e troque ROLLBACK por COMMIT para valer.
BEGIN;

DELETE FROM Colecao_Rostos
 WHERE revogado_em IS NULL
   AND (consentimento_data IS NULL
        OR consentimento_data < TIMESTAMPTZ '2026-11-30 00:00:00-03');

ROLLBACK;
-- COMMIT;
