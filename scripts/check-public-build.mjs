import {readFileSync,readdirSync} from 'node:fs'
for(const file of readdirSync('dist',{recursive:true})){
 if(!/\.(?:html|js|json|map|md|csv)$/.test(file))continue
 const text=readFileSync('dist/'+file,'utf8')
 if(/daily_nutrition_logs|2026-08-27|2026-01-19|Jason Hanna|Megan’s|48h Fast|Extra Deficit/.test(text)||/\.(json|map|csv|md)$/.test(file))throw Error('Check for private or legacy content in '+file)
}
