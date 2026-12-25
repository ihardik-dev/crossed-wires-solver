export const viewport = { width: 640, height: 360 }

export default function setup({ challenge, ctx, data }) {
  // Draw once for a static puzzle. Use challenge.update() for animation.
  ctx.fillStyle = '#101b2d'
  ctx.fillRect(0, 0, challenge.width, challenge.height)
  ctx.fillStyle = '#83ecd0'
  for (const { x, y } of data.dots) {
    ctx.beginPath()
    ctx.arc(x, y, 18, 0, 2 * Math.PI)
    ctx.fill()
  }

  const choices = [2, 3, 4, 5, 6, 7]
  ctx.font = 'bold 28px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  choices.forEach((number, i) => {
    const x = 95 + 90 * i
    ctx.fillStyle = '#283c59'
    ctx.fillRect(x - 38, 258, 76, 68)
    ctx.fillStyle = '#c8dfff'
    ctx.fillText(number, x, 292)
  })

  challenge.on('pointerdown', ({ x, y, button }) => {
    if (button !== 'left' || y < 258 || y >= 326) return
    const choice = choices.find((_, i) => Math.abs(x - (95 + 90 * i)) < 38)
    if (choice) challenge.submit(choice)
  })
  challenge.on('text', ({ text }) => {
    if (choices.includes(Number(text))) challenge.submit(Number(text))
  })
}
