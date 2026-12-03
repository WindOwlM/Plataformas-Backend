// Perfil principal: el primer perfil de cada cuenta. Siempre existe, aunque no
// lo use ningún cliente. Su PIN vive en cuenta.pin_principal, así que quitar al
// cliente que lo usaba no borra ni el perfil ni el PIN.
const { esPuestoQueOcupa, maxPuestosDe } = require('./cuentaEstado');

function limpiarPin(pin) {
    const texto = String(pin ?? '').trim();
    return texto || null;
}

function esPuestoPrincipalActivo(puesto) {
    return !!puesto?.es_principal && String(puesto?.estado || 'activa').toLowerCase() !== 'cortado';
}

async function leerCuenta(supabase, idCuenta) {
    const { data, error } = await supabase
        .from('cuenta')
        .select('id, pin_principal, plataforma ( nombre_plat, max_puestos ), usuario_cuenta ( id, es_principal, estado, vencimiento_usuario )')
        .eq('id', idCuenta)
        .single();
    if (error) throw error;
    return data;
}

// Guarda el PIN del perfil principal y se lo pone también al cliente que lo usa.
// Cuando el cliente sale, el perfil se queda con este último PIN (editable).
async function guardarPinPrincipal(supabase, idCuenta, pin) {
    const valor = limpiarPin(pin);
    if (!valor) return;
    const { error } = await supabase
        .from('cuenta')
        .update({ pin_principal: valor })
        .eq('id', idCuenta);
    if (error) throw error;
    const { error: puestoError } = await supabase
        .from('usuario_cuenta')
        .update({ pin: valor })
        .eq('id_cuenta', idCuenta)
        .eq('es_principal', true)
        .or('estado.is.null,estado.neq.cortado');
    if (puestoError) throw puestoError;
}

// Antes de meter a un cliente en la cuenta: decide si va al perfil principal y
// con qué PIN. Va al principal si se pidió, o si el principal está libre y es
// el único puesto que queda (el principal cuenta dentro del cupo).
async function prepararNuevoPuesto(supabase, idCuenta, { principal, pin } = {}) {
    const cuenta = await leerCuenta(supabase, idCuenta);
    const puestos = cuenta.usuario_cuenta || [];
    // Un cliente vencido sigue en el principal hasta que se corte: puede renovar
    const principalOcupado = puestos.some(esPuestoPrincipalActivo);
    const ocupados = puestos.filter(esPuestoQueOcupa).length;
    const max = maxPuestosDe(cuenta.plataforma);
    // Solo en cuentas que ya tienen el PIN principal puesto: en las viejas aún no
    // se sabe quién está en el principal y no hay que adivinarlo.
    const ultimoPuesto = !principalOcupado && ocupados + 1 >= max && !!limpiarPin(cuenta.pin_principal);

    const esPrincipal = (!!principal && !principalOcupado) || ultimoPuesto;
    if (!esPrincipal) return { es_principal: false, pin: limpiarPin(pin) };

    // El PIN del cliente manda: el perfil principal toma ese PIN. Solo si el
    // cliente no trae PIN se queda con el que ya tenía el perfil.
    const pinFinal = limpiarPin(pin) || limpiarPin(cuenta.pin_principal);

    // Quien tenía la marca (un recordatorio o un vencido) deja de ser el principal.
    const anteriores = puestos.filter((p) => p.es_principal).map((p) => p.id);
    if (anteriores.length) {
        const { error } = await supabase
            .from('usuario_cuenta')
            .update({ es_principal: false })
            .in('id', anteriores);
        if (error) throw error;
    }
    if (pinFinal && pinFinal !== limpiarPin(cuenta.pin_principal)) {
        const { error } = await supabase
            .from('cuenta')
            .update({ pin_principal: pinFinal })
            .eq('id', idCuenta);
        if (error) throw error;
    }
    return { es_principal: true, pin: pinFinal };
}

// Pasa un cliente que ya está en la cuenta al perfil principal.
async function marcarComoPrincipal(supabase, idCuenta, idPuesto) {
    const cuenta = await leerCuenta(supabase, idCuenta);
    const puesto = (cuenta.usuario_cuenta || []).find((p) => p.id === idPuesto);
    if (!puesto) {
        const err = new Error('El cliente no está en esta cuenta.');
        err.status = 404;
        throw err;
    }
    if (String(puesto.estado || '').toLowerCase() === 'cortado') {
        const err = new Error('Este registro es solo un recordatorio; no puede ser el perfil principal.');
        err.status = 400;
        throw err;
    }
    const { error: quitarError } = await supabase
        .from('usuario_cuenta')
        .update({ es_principal: false })
        .eq('id_cuenta', idCuenta)
        .neq('id', idPuesto);
    if (quitarError) throw quitarError;

    const { data: actual, error: leerError } = await supabase
        .from('usuario_cuenta')
        .select('pin')
        .eq('id', idPuesto)
        .single();
    if (leerError) throw leerError;

    // El PIN del cliente manda: el perfil principal cambia a ese PIN.
    const pinFinal = limpiarPin(actual?.pin) || limpiarPin(cuenta.pin_principal);
    const { error } = await supabase
        .from('usuario_cuenta')
        .update({ es_principal: true, ...(pinFinal ? { pin: pinFinal } : {}) })
        .eq('id', idPuesto);
    if (error) throw error;
    if (pinFinal && pinFinal !== limpiarPin(cuenta.pin_principal)) {
        await guardarPinPrincipal(supabase, idCuenta, pinFinal);
    }
}

// Si se cambió el PIN de un cliente que está en el perfil principal, el PIN
// del perfil cambia con él. Sin PIN, vuelve a tener el del perfil.
async function sincronizarPinDePuesto(supabase, idCuenta, idPuesto, pin) {
    const { data: puesto, error } = await supabase
        .from('usuario_cuenta')
        .select('id, es_principal, estado')
        .eq('id', idPuesto)
        .eq('id_cuenta', idCuenta)
        .maybeSingle();
    if (error) throw error;
    if (!esPuestoPrincipalActivo(puesto)) return;
    if (limpiarPin(pin)) {
        await guardarPinPrincipal(supabase, idCuenta, pin);
        return;
    }
    const { data: cuenta } = await supabase
        .from('cuenta')
        .select('pin_principal')
        .eq('id', idCuenta)
        .single();
    if (limpiarPin(cuenta?.pin_principal)) {
        await supabase.from('usuario_cuenta').update({ pin: cuenta.pin_principal }).eq('id', idPuesto);
    }
}

module.exports = {
    limpiarPin,
    guardarPinPrincipal,
    prepararNuevoPuesto,
    marcarComoPrincipal,
    sincronizarPinDePuesto,
};
