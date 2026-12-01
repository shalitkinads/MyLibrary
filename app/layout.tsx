import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog';
import PawCursor from '@/components/PawCursor';
const lora=localFont({src:[{path:'./fonts/Lora.ttf',weight:'400 700',style:'normal'},{path:'./fonts/Lora-Italic.ttf',weight:'400 700',style:'italic'}],variable:'--font-lora',display:'swap'});
const manrope=localFont({src:'./fonts/Manrope.ttf',weight:'200 800',variable:'--font-manrope',display:'swap'});
export const metadata: Metadata = { title:'Личная библиотека', description:'Ваши книги, любимые авторы и будущие открытия в одном месте.',robots:{index:false,follow:false} };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ru" className={`${lora.variable} ${manrope.variable}`}><body><PawCursor/><UnsavedChangesDialog/>{children}</body></html>; }
