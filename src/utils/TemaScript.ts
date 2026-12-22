export const CLAVE_TEMA = 'kuenta-theme';

/** Script que corre antes de pintar: claro por defecto, oscuro solo si el usuario lo eligió. */
export const SCRIPT_TEMA = `try{if(localStorage.getItem('${CLAVE_TEMA}')==='dark'){document.documentElement.classList.add('dark');document.body&&document.body.classList.add('dark')}}catch(e){}`;
