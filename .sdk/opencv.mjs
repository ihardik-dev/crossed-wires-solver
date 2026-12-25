// The trusted worker owns OpenCV's WASM instance. The solver owns only bytes in
// QuickJS. No pointers, embind objects, imports or host globals cross the boundary.
let loaded
export function loadOpenCV(source) {
  if (!/\bcv\b/.test(source)) return
  loaded ??= import('./opencv-library.mjs').then(module => module.ready)
  return loaded
}

const colors = [
  'COLOR_RGBA2GRAY','COLOR_RGB2GRAY','COLOR_BGR2GRAY','COLOR_BGRA2GRAY',
  'COLOR_GRAY2RGBA','COLOR_GRAY2RGB','COLOR_GRAY2BGR','COLOR_RGBA2RGB',
  'COLOR_RGBA2BGR','COLOR_RGB2RGBA','COLOR_BGR2RGBA','COLOR_RGB2BGR',
  'COLOR_RGB2HSV','COLOR_HSV2RGB','COLOR_BGR2HSV','COLOR_HSV2BGR',
]
const constants = [
  ...colors, 'CV_8U','CV_8UC1','CV_8UC2','CV_8UC3','CV_8UC4',
  'THRESH_BINARY','THRESH_BINARY_INV','THRESH_TRUNC','THRESH_TOZERO',
  'THRESH_TOZERO_INV','THRESH_OTSU','THRESH_TRIANGLE',
  'INTER_NEAREST','INTER_LINEAR','INTER_AREA','INTER_CUBIC',
  'BORDER_DEFAULT','BORDER_CONSTANT','BORDER_REPLICATE','BORDER_REFLECT','BORDER_REFLECT_101',
]

function check(condition, message = 'Invalid OpenCV arguments.') {
  if (!condition) throw Error(message)
}

function dimension(n) {
  check(Number.isInteger(n) && n >= 1 && n <= 2048, 'OpenCV dimensions must be 1–2048.')
  return n
}

export const solverBytes = 32 * 1024 * 1024

// This QuickJS build reports an incomplete malloc count for typed arrays.
// Check its live object census as well, including the buffers kept across ticks.
export function checkSolverMemory(vm, additional = 0) {
  const used = vm.runtime.computeMemoryUsage().consume(info =>
    vm.getProp(info,'memory_used_size').consume(value => vm.getNumber(value)))
  check(Number.isFinite(used) && used + additional <= solverBytes, 'Solver memory limit reached (32 MiB).')
}

// Allocate native matrices only for the duration of a single bounded call.
function operate(vm, cv, [name, h, w, type, input, second, ...params]) {
  check(name && vm.typeof(name) === 'string' && input && second && params.length <= 5)
  const op = vm.getString(name)
  const number = handle => {
    check(vm.typeof(handle) === 'number')
    const n = vm.getNumber(handle)
    check(Number.isFinite(n) && Math.abs(n) <= 1e6)
    return n
  }
  const rows = dimension(number(h)), cols = dimension(number(w)), format = number(type)
  check([0, 8, 16, 24].includes(format), 'Use 8-bit matrices with 1–4 channels.')
  const [a,b,c,d,e] = params.map(number)
  const mats = []
  function matrix(buffer) {
    const mat = new cv.Mat(rows, cols, format)
    mats.push(mat)
    vm.getArrayBuffer(buffer).consume(({ value: bytes }) => {
      check(bytes.length === mat.data.length, 'OpenCV matrix size mismatch.')
      mat.data.set(bytes)
    })
    return mat
  }
  try {
    const src = matrix(input)
    const dst = new cv.Mat()
    mats.push(dst)
    let result
    switch (op) {
      case 'mean': return vm.newString(JSON.stringify(cv.mean(src)))
      case 'minMaxLoc':
      case 'countNonZero':
        check(format === 0, op + ' needs a single channel.')
        return vm.newString(JSON.stringify(cv[op](src)))
      case 'cvtColor':
        check(colors.some(key => cv[key] === a))
        cv.cvtColor(src, dst, a)
        break
      case 'threshold':
        check(Number.isInteger(c) && c >= 0 && c <= 20 && a !== undefined && b !== undefined)
        result = cv.threshold(src, dst, a, b, c)
        break
      case 'GaussianBlur':
        check([a,b].every(n => Number.isInteger(n) && n > 0 && n <= 31 && n % 2))
        check(c >= 0 && d >= 0 && [0,1,2,4].includes(e))
        cv.GaussianBlur(src, dst, new cv.Size(a,b), c,d,e)
        break
      case 'Canny':
        check(a >= 0 && b >= 0 && [3,5,7].includes(c))
        cv.Canny(src, dst, a,b,c,!!d)
        break
      case 'resize':
        check([0,1,2,3].includes(c))
        cv.resize(src, dst, new cv.Size(dimension(a),dimension(b)), 0,0,c)
        break
      case 'absdiff': case 'add': case 'subtract':
      case 'bitwise_and': case 'bitwise_or': case 'bitwise_xor':
        cv[op](src, matrix(second), dst)
        break
      case 'bitwise_not': cv.bitwise_not(src, dst); break
      default: throw Error('Unsupported OpenCV operation.')
    }
    checkSolverMemory(vm, dst.data.byteLength)
    const output = vm.newArray()
    // Copy only the result region, never the backing WebAssembly heap.
    vm.newArrayBuffer(dst.data.slice().buffer).consume(handle => vm.setProp(output,0,handle))
    vm.newNumber(dst.type()).consume(handle => vm.setProp(output,1,handle))
    if (result !== undefined) vm.newNumber(result).consume(handle => vm.setProp(output,2,handle))
    return output
  } finally {
    for (const mat of mats) mat.delete()
  }
}

// This adapter runs in the guest. Matrix data stays mutable across observations
// and counts against the existing per-round VM memory limit.
const adapter = `(function (run, reserve, constants) {
  const cv = JSON.parse(constants)
  class Mat {
    constructor(rows = 0, cols = 0, type = 0) {
      if (![rows,cols].every(n => Number.isInteger(n) && n >= 0 && n <= 2048)
          || ![0,8,16,24].includes(type)) throw Error('Invalid 8-bit Mat dimensions or type.')
      this.rows = rows
      this.cols = cols
      this._type = type
      const length = rows * cols * this.channels()
      if (length) reserve(length)
      this.data = new Uint8Array(length)
    }
    static zeros(rows,cols,type) { return new Mat(rows,cols,type) }
    type() { return this._type }
    channels() { return 1 + this._type / 8 }
    empty() { return !this.data?.length }
    clone() { return cv.matFromArray(this.rows,this.cols,this._type,this.data) }
    delete() { this.data = null }
  }
  cv.Mat = Mat
  cv.Size = class Size { constructor(width,height) { this.width = width; this.height = height } }
  cv.matFromArray = (rows,cols,type,values) => {
    const mat = new Mat(rows,cols,type)
    if (mat.data.length !== values.length) throw Error('OpenCV matrix size mismatch.')
    mat.data.set(values)
    return mat
  }
  cv.matFromImageData = ({height,width,data}) => cv.matFromArray(height,width,cv.CV_8UC4,data)
  function apply(name, src, dst, other, ...args) {
    if (!(src instanceof Mat) || src.empty()) throw Error('Expected a nonempty cv.Mat.')
    if (other && (other.rows !== src.rows || other.cols !== src.cols || other.type() !== src.type()))
      throw Error('OpenCV inputs must match in size and type.')
    if (dst && (!(dst instanceof Mat) || !dst.data)) throw Error('Expected a destination cv.Mat.')
    const value = run(name, src.rows, src.cols, src.type(), src.data.buffer, other?.data.buffer, ...args)
    if (typeof value === 'string') return JSON.parse(value)
    dst.rows = name === 'resize' ? args[1] : src.rows
    dst.cols = name === 'resize' ? args[0] : src.cols
    dst._type = value[1]
    dst.data = new Uint8Array(value[0])
    return value[2]
  }
  for (const name of ['mean','minMaxLoc','countNonZero'])
    cv[name] = src => apply(name,src)
  for (const name of ['absdiff','add','subtract','bitwise_and','bitwise_or','bitwise_xor'])
    cv[name] = (a,b,dst) => apply(name,a,dst,b)
  cv.bitwise_not = (src,dst) => apply('bitwise_not',src,dst)
  cv.cvtColor = (src,dst,code) => apply('cvtColor',src,dst,null,code)
  cv.threshold = (src,dst,v,max,type) => apply('threshold',src,dst,null,v,max,type)
  cv.GaussianBlur = (src,dst,size,x,y=0,border=cv.BORDER_DEFAULT) =>
    apply('GaussianBlur',src,dst,null,size.width,size.height,x,y,border)
  cv.Canny = (src,dst,low,high,aperture=3,l2=false) => apply('Canny',src,dst,null,low,high,aperture,+l2)
  cv.resize = (src,dst,size,fx=0,fy=0,method=cv.INTER_LINEAR) => {
    if (!size.width || !size.height) throw Error('Use an explicit resize width and height.')
    return apply('resize',src,dst,null,size.width,size.height,method)
  }
  return Object.freeze(cv)
})`

export function installOpenCV(vm, library) {
  if (!library) return
  const { cv } = library
  const values = Object.fromEntries(constants.map(name => [name,cv[name]]))
  const run = vm.newFunction('opencv', (...args) => {
    try { return operate(vm, cv, args) }
    catch (error) { throw Error(error?.message || 'OpenCV rejected the input. Check channels and parameters.') }
  })
  const reserve = vm.newFunction('checkImageSize', length => {
    const bytes = vm.getNumber(length)
    check(Number.isInteger(bytes) && bytes > 0)
    checkSolverMemory(vm, bytes)
  })
  const factory = vm.unwrapResult(vm.evalCode(adapter))
  const config = vm.newString(JSON.stringify(values))
  try {
    vm.unwrapResult(vm.callFunction(factory,vm.undefined,run,reserve,config))
      .consume(api => vm.setProp(vm.global,'cv',api))
  } finally {
    run.dispose()
    reserve.dispose()
    factory.dispose()
    config.dispose()
  }
}
