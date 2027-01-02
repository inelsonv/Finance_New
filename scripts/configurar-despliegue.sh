#!/usr/bin/env bash
# Se corre UNA sola vez en Google Cloud Shell, con la cuenta dueña del proyecto.
# Permite que GitHub Actions, solo desde la rama main de este repositorio,
# despliegue las funciones de Firebase. No crea ni guarda ninguna clave.
# Se puede repetir sin problema.
set -euo pipefail

PROYECTO="finance-6e127"
NUMERO="10299682336"
REPO="inelsonv/Finance_New"
CUENTA="github-despliegue@${PROYECTO}.iam.gserviceaccount.com"
POOL="projects/${NUMERO}/locations/global/workloadIdentityPools/github"

real="$(gcloud projects describe "$PROYECTO" --format='value(projectNumber)')"
if [ "$real" != "$NUMERO" ]; then
  echo "El número del proyecto no coincide ($real). No se cambió nada." >&2
  exit 1
fi

echo "1/4 Activando servicios..."
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com --project="$PROYECTO" --quiet

echo "2/4 Creando la cuenta de despliegue..."
gcloud iam service-accounts describe "$CUENTA" --project="$PROYECTO" >/dev/null 2>&1 ||
  gcloud iam service-accounts create github-despliegue --project="$PROYECTO" \
    --display-name="Despliegue desde GitHub"
for _ in 1 2 3 4 5 6; do
  gcloud iam service-accounts describe "$CUENTA" --project="$PROYECTO" >/dev/null 2>&1 && break
  sleep 5
done

echo "3/4 Dando permisos para desplegar funciones..."
for rol in cloudfunctions.admin run.admin cloudscheduler.admin artifactregistry.admin \
  secretmanager.viewer firebase.viewer serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROYECTO" --member="serviceAccount:${CUENTA}" \
    --role="roles/${rol}" --condition=None --quiet >/dev/null
done
# Solo puede usar las cuentas con las que corren las funciones, no todas.
for runtime in "${NUMERO}-compute@developer.gserviceaccount.com" "${PROYECTO}@appspot.gserviceaccount.com"; do
  if gcloud iam service-accounts describe "$runtime" --project="$PROYECTO" >/dev/null 2>&1; then
    gcloud iam service-accounts add-iam-policy-binding "$runtime" --project="$PROYECTO" \
      --member="serviceAccount:${CUENTA}" --role="roles/iam.serviceAccountUser" --quiet >/dev/null
  fi
done

echo "4/4 Conectando con GitHub..."
gcloud iam workload-identity-pools describe github --project="$PROYECTO" --location=global >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools create github --project="$PROYECTO" --location=global \
    --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers describe finance-new --project="$PROYECTO" \
  --location=global --workload-identity-pool=github >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools providers create-oidc finance-new --project="$PROYECTO" \
    --location=global --workload-identity-pool=github --display-name="Finance_New" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository == '${REPO}' && assertion.ref == 'refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding "$CUENTA" --project="$PROYECTO" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/${POOL}/attribute.repository/${REPO}" --quiet >/dev/null

echo
echo "LISTO. GitHub ya puede desplegar las funciones de ${PROYECTO}."
