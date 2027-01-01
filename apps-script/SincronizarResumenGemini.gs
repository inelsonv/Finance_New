/**
 * Sincroniza automáticamente el resumen financiero de Smart Finance en un
 * Google Doc de tu Google Drive (para consultarlo por voz desde la app de Gemini).
 *
 * Cómo configurarlo una sola vez (2 minutos):
 * 1. Abre https://script.google.com y crea un nuevo proyecto llamado "SmartFinance Drive Sync".
 * 2. Pega este código y coloca tu EMAIL_WEBHOOK_SECRET en WEBHOOK_SECRET.
 * 3. Crea un activador (Reloj / Triggers) para ejecutar `sincronizarResumenDiario`
 *    cada hora (Time-driven -> Hour timer -> Every hour).
 *    El script consulta automáticamente la hora que elegiste en Configuración
 *    (por defecto 5:00 AM RD) y solo actualiza el documento a esa hora.
 * 4. Para probarlo de inmediato la primera vez, ejecuta `sincronizarResumenAhora`.
 */

const SUMMARY_ENDPOINT =
  "https://us-central1-finance-6e127.cloudfunctions.net/obtenerResumenFinancieroGemini";
const WEBHOOK_SECRET = "PEGA_AQUI_TU_EMAIL_WEBHOOK_SECRET";

function sincronizarResumenDiario() {
  ejecutarSincronizacion_(false);
}

function sincronizarResumenAhora() {
  ejecutarSincronizacion_(true);
}

function ejecutarSincronizacion_(forzar) {
  const url = SUMMARY_ENDPOINT + (forzar ? "?force=1" : "");
  const resp = UrlFetchApp.fetch(url, {
    method: "get",
    headers: { "x-webhook-secret": WEBHOOK_SECRET },
    muteHttpExceptions: true,
  });

  const code = resp.getResponseCode();
  if (code !== 200) {
    throw new Error("Error consultando resumen (" + code + "): " + resp.getContentText());
  }

  const data = JSON.parse(resp.getContentText());
  if (!data.ok || !data.debeSincronizar) {
    Logger.log(
      "Sin sincronización esta hora (activo=" +
        data.activo +
        ", horaConfigurada=" +
        data.horaConfigurada +
        ", horaActualRD=" +
        data.horaActualRD +
        ")."
    );
    return;
  }

  let doc;
  const props = PropertiesService.getScriptProperties();
  const docId = data.fileId || props.getProperty("SMARTFINANCE_DOC_ID") || "";

  if (docId) {
    try {
      doc = DocumentApp.openById(docId);
    } catch (e) {
      Logger.log("No se pudo abrir el documento " + docId + ", creando uno nuevo.");
    }
  }

  if (!doc) {
    doc = DocumentApp.create(data.nombreDocumento || "SmartFinance - Resumen Financiero");
    props.setProperty("SMARTFINANCE_DOC_ID", doc.getId());
  } else if (data.nombreDocumento && doc.getName() !== data.nombreDocumento) {
    doc.setName(data.nombreDocumento);
  }

  const body = doc.getBody();
  body.clear();
  body.setText(data.contenido || "");
  doc.saveAndClose();

  // Reportar a Smart Finance la hora de sincronización y el ID del documento
  UrlFetchApp.fetch(SUMMARY_ENDPOINT + "?force=1&markSynced=1", {
    method: "post",
    contentType: "application/json",
    headers: { "x-webhook-secret": WEBHOOK_SECRET },
    payload: JSON.stringify({
      fileId: doc.getId(),
      fileUrl: doc.getUrl(),
    }),
    muteHttpExceptions: true,
  });

  Logger.log("Resumen actualizado en Google Drive: " + doc.getUrl());
}
