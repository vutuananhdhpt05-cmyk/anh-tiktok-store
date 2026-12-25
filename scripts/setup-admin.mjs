import { openDatabase } from '../backend/database.mjs';
import { hashPassword } from '../backend/api.mjs';
import { validateCredentials } from '../backend/validation.mjs';
import path from 'node:path';
const credentials = validateCredentials({name:process.env.ADMIN_NAME,email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD},true);
const store=openDatabase(path.resolve(process.env.STORE_DATA_DIR || 'data','store.sqlite'));
try {
  if(store.admin())throw new Error('An administrator already exists. Existing credentials were not changed.');
  const passwordHash=await hashPassword(credentials.password);store.createAdmin({...credentials,passwordHash});
  console.log('Administrator created. Remove ADMIN_PASSWORD from the environment after setup.');
}finally{store.close();}
