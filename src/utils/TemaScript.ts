// Clave nueva: la anterior guardaba "oscuro" sin que el usuario lo eligiera
export const CLAVE_TEMA = 'kuenta:tema';

/** Script que corre antes de pintar: claro por defecto, oscuro solo si el usuario lo eligió. */
export const SCRIPT_TEMA = `try{if(localStorage.getItem('${CLAVE_TEMA}')==='dark'){document.documentElement.classList.add('dark');document.body&&document.body.classList.add('dark')}}catch(e){}`;
