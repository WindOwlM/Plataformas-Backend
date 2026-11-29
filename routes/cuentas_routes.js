const express = require('express');
const router = express.Router();
const cuentasController = require('../controllers/cuentas_controller.js');
const porUbicarController = require('../controllers/por_ubicar_controller.js');
const verificarAdmin = require('../middlewares/auth_middleware.js');

router.post('/crear', verificarAdmin, cuentasController.crearCuenta);
router.get('/vencimientos', verificarAdmin, cuentasController.obtenerVencimientos);
router.patch('/vencimientos/fecha', verificarAdmin, cuentasController.actualizarFechaVencimiento);
router.post('/vencimientos/renovar', verificarAdmin, cuentasController.renovarAsignaciones);
router.get('/', verificarAdmin, cuentasController.obtenerCuentas);
router.get('/:id/contrasena', verificarAdmin, cuentasController.obtenerContrasena);
router.post('/:id/puestos', verificarAdmin, cuentasController.crearPuesto);
router.patch('/:id/puestos/:puestoId', verificarAdmin, cuentasController.actualizarPuesto);
router.post('/:id/puestos/:puestoId/ubicar', verificarAdmin, porUbicarController.moverDesdeCuenta);
router.post('/:id/puestos/:puestoId/reubicar', verificarAdmin, cuentasController.reubicarPuesto);
router.delete('/:id/puestos/:puestoId', verificarAdmin, cuentasController.eliminarPuesto);
router.patch('/:id/pin-principal', verificarAdmin, cuentasController.actualizarPinPrincipal);
router.patch('/:id/estado', verificarAdmin, cuentasController.cambiarEstado);
router.patch('/:id', verificarAdmin, cuentasController.actualizarCuenta);
router.delete('/:id', verificarAdmin, cuentasController.eliminarCuenta);

module.exports = router;