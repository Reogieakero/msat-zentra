from PIL import Image
im = Image.open("screenshot.png").convert("L")
for name, box in [("lock",(95,352,150,407)), ("arrow",(520,905,600,970))]:
    c = im.crop(box); w,h=c.size; px=c.load()
    print("---",name, box)
    chars = "@%#*+=-:. "
    for y in range(h):
        line=""
        for x in range(w):
            line += chars[min(9, px[x,y]*10//256)]
        print(line)
