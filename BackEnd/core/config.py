# config.py
import os
from dotenv import load_dotenv, find_dotenv

load_dotenv(find_dotenv())

# Configurações AWS
# Região us-east-2 desde a troca de conta AWS (2026-11-30). Na conta atual uma
# SCP da Organization nega o Rekognition em us-east-1 (AccessDenied "explicit
# deny in a service control policy"). O bucket precisa estar na MESMA região do
# Rekognition: o index_faces lê a foto direto do S3.
AWS_REGION = os.getenv("AWS_REGION", "us-east-2")
COLLECTION_ID = os.getenv("COLLECTION_ID", "sala_de_aula")
BUCKET_NAME = os.getenv("BUCKET_NAME", "faces-sala-aula-2026")

# ---------------------------------------------------------------------------
# Threshold de reconhecimento facial (similaridade mínima 0-100).
# Valores mais altos = menos false positives, mais false negatives.
#
# Havia um segundo threshold, para presença por selfie no app. O endpoint que o
# usava foi removido junto com o fluxo de selfie (sem liveness e sem vínculo com
# a sala), e a variável ficou órfã — config documentada para feature inexistente
# é convite a alguém religar o caminho errado.
# ---------------------------------------------------------------------------
# Câmera fixa na sala — distância variável, iluminação irregular, múltiplos rostos.
# Valor menor reflete maior tolerância empírica, NÃO menor exigência de segurança.
# Revisar se a taxa de false positives crescer.
FACE_MATCH_THRESHOLD_SALA = int(os.getenv("FACE_MATCH_THRESHOLD_SALA", "90"))


# Você pode adicionar validação aqui se quiser garantir que as variáveis existam
if not BUCKET_NAME or not COLLECTION_ID:
    print("⚠️  AVISO: Variáveis de ambiente da AWS não configuradas corretamente no .env")

# ---------------------------------------------------------------------------
# LGPD Export — Chave HMAC para assinar manifestos de integridade (Art. 18).
# Gere com: python -c "import secrets; print(secrets.token_hex(32))"
# ---------------------------------------------------------------------------
SCPI_EXPORT_HMAC_KEY = os.getenv("SCPI_EXPORT_HMAC_KEY")
if not SCPI_EXPORT_HMAC_KEY:
    raise RuntimeError(
        "SCPI_EXPORT_HMAC_KEY não definida. Gere com: "
        "python -c \"import secrets; print(secrets.token_hex(32))\""
    )

# ---------------------------------------------------------------------------
# LGPD Consentimento — versão vigente da política de privacidade.
# Fica em código (não em env) de propósito: o git guarda quem mudou e quando,
# que é exatamente o que se precisa provar num questionamento sobre consentimento.
# Bump = editar portal/privacy.html + trocar as duas constantes abaixo.
# ---------------------------------------------------------------------------
# 1.1 (2026-11-30): região da AWS passou de us-east-1 (Virgínia) para us-east-2
# (Ohio) com a troca de conta. País e base legal (Art. 33, II) não mudaram.
POLITICA_PRIVACIDADE_VERSAO = "1.1"
POLITICA_PRIVACIDADE_VIGENCIA = "2026-11-30"
SCPI_PRIVACY_URL = os.getenv("SCPI_PRIVACY_URL", "")