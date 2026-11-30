'use client';
import FavoriteAuthorButton from './FavoriteAuthorButton';
export default function FavoriteBookButton(props:{favorite:boolean;name:string;onToggle:()=>Promise<void>}){return <FavoriteAuthorButton {...props} kind="book"/>;}
