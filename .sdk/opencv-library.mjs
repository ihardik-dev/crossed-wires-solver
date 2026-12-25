import lib from '@techstark/opencv-js'

// OpenCV 4.12 exports a thenable which resolves to itself. Keep it behind an
// ES module boundary so a bundler's dynamic import never awaits it directly.
export const ready = new Promise((resolve, reject) => {
  const initialized = cv => resolve({ cv })
  if (lib.Mat) initialized(lib)
  else lib.then(initialized, reject)
})
