import { Injectable } from '@angular/core';
import { Product, ProductImportPreview } from '@stores/domain';

@Injectable({ providedIn: 'root' })
export class ImportService {
  previewProductCsv(csv: string): ProductImportPreview {
    const lines: string[][] = [];
    let row: string[] = [], value = '', quoted = false;
    const source = csv.replace(/^\uFEFF/, '');
    for (let i=0;i<source.length;i++) {
      const char=source[i];
      if(char==='"') {
        if(quoted && source[i+1]==='"'){value+='"';i++;}else quoted=!quoted;
      } else if(char===','&&!quoted){row.push(value.trim());value='';}
      else if((char==='\n'||char==='\r')&&!quoted){
        row.push(value.trim());if(row.some(Boolean))lines.push(row);row=[];value='';
        if(char==='\r'&&source[i+1]==='\n')i++;
      } else value+=char;
    }
    row.push(value.trim());if(row.some(Boolean))lines.push(row);
    const issues: { row: number; field: string; message: string }[] = [];
    if(quoted)issues.push({row:lines.length,field:'csv',message:'Comillas sin cerrar'});
    if(['sku','name','price','stock','unit'].some((header,index)=>lines[0]?.[index]!==header)) {
      issues.push({row:1,field:'csv',message:'Cabecera requerida: sku,name,price,stock,unit'});
    }
    const invalidRows = new Set<number>();
    const products = lines.slice(1).map((line, index) => {
      const row = index + 2;
      const before=issues.length;
      const [sku = '', name = '', price = '', stock = '', unit = 'unidad'] = line;
      const numericPrice = Number(price);
      const numericStock = Number(stock);

      if (!sku) issues.push({ row, field: 'sku', message: 'SKU requerido' });
      if (!name) issues.push({ row, field: 'name', message: 'Nombre requerido' });
      if (!price || !Number.isFinite(numericPrice) || numericPrice < 0) issues.push({ row, field: 'price', message: 'Precio invalido' });
      if (!stock || !Number.isInteger(numericStock) || numericStock < 0) issues.push({ row, field: 'stock', message: 'Stock invalido' });
      if(issues.length>before)invalidRows.add(row);

      return {
        sku,
        name,
        price: Number.isFinite(numericPrice) ? numericPrice : 0,
        stock: Number.isInteger(numericStock) ? numericStock : 0,
        unit
      };
    });

    return {
      validRows: products.length - invalidRows.size,
      issues,
      products
    };
  }
}
