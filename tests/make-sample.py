"""Create tests/sample-products.xlsx — a realistic import test file with deliberate errors."""
import openpyxl, os
wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Products"
headers = ["Product Name","Category","Size","Colour","Barcode","IMEI/Serial","Buying Price","Selling Price","MRP","Stock Qty","Unit","Warranty (months)","GST %"]
ws.append(headers)
rows = [
 ["Cotton Saree","Saree","","Red","8901001","",350,499,699,20,"pc",0,5],
 ["Georgette Saree","Saree","","Purple","8901002","",280,399,599,15,"pc",0,5],
 ["Mens Kurta","Kurta","L","White","8901003","",420,650,899,12,"pc",0,5],
 ["No Price Item","Kurta","M","Blue","8901004","",200,"",399,5,"pc",0,5],      # missing price -> error
 ["Duplicate Barcode Item","Saree","","Green","8901001","",300,450,599,8,"pc",0,5], # duplicate barcode -> error
 ["Auto Barcode Blouse","Blouse","32","Black","","",120,199,299,30,"pc",0,5],       # empty barcode -> auto
 ["Smart Watch","Electronics","","Black","8901007","IMEI123456789012",900,1499,1999,6,"pc",12,18],
]
for r in rows: ws.append(r)
out = os.path.join(os.path.dirname(__file__), "sample-products.xlsx")
wb.save(out); print("wrote", out)
