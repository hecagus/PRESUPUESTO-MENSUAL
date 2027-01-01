// El plugin aporta permiso especial de alarma exacta en su manifest. Preview
// no lo solicita ni lo necesita: el manifest del APK lo retira explícitamente.
import { readFile,writeFile } from 'node:fs/promises';
const file=new URL('./android/app/src/main/AndroidManifest.xml',import.meta.url);
let xml=await readFile(file,'utf8');
if(!xml.includes('xmlns:tools='))xml=xml.replace('<manifest ','<manifest xmlns:tools="http://schemas.android.com/tools" ');
if(!xml.includes('android.permission.SCHEDULE_EXACT_ALARM'))xml=xml.replace('</manifest>','    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" tools:node="remove" />\n</manifest>');
xml=xml.replace('android:allowBackup="true"','android:allowBackup="false"');
await writeFile(file,xml);
