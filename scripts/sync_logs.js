// Legacy parser exports for local imports. Never publish personal logs.
export * from '../src/logParser.js'
export function main(){throw Error('Public log sync retired. Use the private journal.')}
if(process.argv[1]?.endsWith('/sync_logs.js'))main()
