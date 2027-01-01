// driver.js — что видеокарта умеет сверх обязательного минимума WebGL2. Спрашиваем один раз, до первой цели; чем обойтись, если не умеет, решает stage.js.
//   half — рисовать в полуплавающие цели. Без них нет ни запаса яркости, ни сияния: включается безопасный режим (safe.js);
//   msaa — сколько сэмплов тянет такая цель: спецификация не обещает ни одного;
//   side — предел стороны текстуры и буфера: по нему режем плотность кадра. Картинку больше предела three ужимает сам.
export function probe(gl, want = 4) {
  let half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')), msaa = 0;
  if (half) { // расширение числится, а цель не собирается — бывает и так: проверяем делом
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 4, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    half = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteFramebuffer(f); gl.deleteTexture(t);
    for (const n of gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || []) if (n <= want && n > msaa) msaa = n;
  }
  return { half, msaa, side: Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 2048) };
}
