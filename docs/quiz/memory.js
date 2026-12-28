'use strict';
// Im isolierten Demo-Dokument nur flüchtige Einstellungen verwenden.
function memoryStore(){
  const data=new Map();
  return {getItem:key=>data.get(key)??null,setItem:(key,v)=>data.set(key,String(v)),removeItem:key=>data.delete(key)};
}
const localStorage=memoryStore(),sessionStorage=memoryStore();
