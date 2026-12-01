export function bookCountLabel(count:number){const last=count%10,lastTwo=count%100;return `${count} ${lastTwo>=11&&lastTwo<=14?'книг':last===1?'книга':last>=2&&last<=4?'книги':'книг'}`;}
