-- La pestana Biblioteca pasa a llamarse Entrenamiento (aloja rutinas,
-- ejercicios y programas). El tab_key y la ruta /biblioteca no cambian.
update public.role_tabs
   set label = 'Entrenamiento'
 where tab_key = 'biblioteca';
