// Contactos de las entidades (bancos, financieras, comercios) para el conector MCP.
// Solo lectura. Expone únicamente los datos de contacto: nunca las notas ni los
// datos de la tarjeta de afiliado, y no lee el directorio personal de Contactos.

function normalizar(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function texto(val) {
  return typeof val === "string" || typeof val === "number" ? String(val).trim() : "";
}

// Mismo criterio que src/lib/whatsappNotif.js (10 dígitos -> antepone 1), pero
// descarta números incompletos o con varios teléfonos en el mismo campo.
function telefonoWhatsapp(raw) {
  const digitos = texto(raw).replace(/\D/g, "");
  if (digitos.length === 10) return `1${digitos}`;
  return digitos.length >= 11 && digitos.length <= 15 ? digitos : null;
}

function construirContactosEntidades(entidades, prestamos, { nombre = "", soloConTelefono = false } = {}) {
  const q = normalizar(nombre);
  const activos = (prestamos || []).filter((p) => p.estado !== "Pagado" && p.estado !== "Cancelado");

  const lista = (entidades || [])
    .filter((e) => texto(e.name) && (!q || normalizar(e.name).includes(q)))
    .map((e) => {
      const suyos = activos.filter((p) =>
        p.entidadId ? p.entidadId === e.id : normalizar(p.entidadName) === normalizar(e.name)
      );
      const telEntidad = texto(e.phone);
      const telPrestamo = suyos.map((p) => texto(p.telefono)).find(Boolean) || "";
      const telefono = telEntidad || telPrestamo;
      const wa = telefonoWhatsapp(telefono);
      return {
        id: e.id,
        nombre: texto(e.name),
        tipo: texto(e.type) || null,
        telefono: telefono || "sin registrar",
        telefonoOrigen: telefono ? (telEntidad ? "entidad" : "préstamo") : null,
        whatsappUrl: wa ? `https://wa.me/${wa}` : null,
        avisosWhatsappActivos: e.notificarWhatsapp !== false,
        direccion: texto(e.address) || "sin registrar",
        urlPago: texto(e.urlPago) || null,
        prestamosActivos: suyos.map((p) => texto(p.numero) || texto(p.concepto) || p.id),
        ...(telefono && !wa ? { aviso: "El teléfono guardado no tiene un formato válido para WhatsApp." } : {}),
      };
    })
    .filter((e) => !soloConTelefono || e.telefonoOrigen)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  return {
    total: lista.length,
    sinTelefono: lista.filter((e) => !e.telefonoOrigen).length,
    entidades: lista,
  };
}

module.exports = { construirContactosEntidades, telefonoWhatsapp };
