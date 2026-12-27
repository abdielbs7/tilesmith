// canvasOrient.js: dibujar una imagen (o lo que dibuje drawFn) respetando el
// volteo horizontal/vertical/diagonal de un gid -- extraido de MapCanvas.vue
// para que ObjectCollisionDialog.vue (fondo de un grupo de tiles estampado)
// pueda dibujar tiles volteados con la misma matematica, sin duplicarla.

// drawOriented dibuja una imagen (o una porcion de ella, segun que haga
// drawFn) centrada en (cx, cy) con tamano final (w, h), aplicando el volteo
// horizontal/vertical/diagonal de un gid -- misma formula que
// maprenderer.cpp del Tiled real. El orden de llamadas aca abajo (scale
// antes que rotate en el codigo) fue verificado a mano con un caso
// concreto (D=1,H=0,V=0 tiene que mandar la esquina superior-izquierda a la
// inferior-derecha): la transformacion llamada mas tarde es la que el canvas
// le aplica PRIMERO al punto dibujado, asi que para lograr "rotar primero,
// escalar despues" el scale() tiene que ir antes que el rotate() en el codigo.
export function drawOriented(ctx, drawFn, cx, cy, w, h, flipH, flipV, flipD) {
  if (!flipH && !flipV && !flipD) {
    drawFn(cx - w / 2, cy - h / 2, w, h)
    return
  }
  ctx.save()
  ctx.translate(cx, cy)
  if (flipD) {
    ctx.scale(flipV ? -1 : 1, flipH ? 1 : -1)
    ctx.rotate(Math.PI / 2)
  } else {
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1)
  }
  drawFn(-w / 2, -h / 2, w, h)
  ctx.restore()
}
