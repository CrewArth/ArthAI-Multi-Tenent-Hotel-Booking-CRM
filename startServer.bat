@echo off
wt.exe -M ^
new-tab --title "frontend" -d "E:\RishabhGuestHouseBooking\frontend" powershell -NoExit -Command "npm run dev" ; ^
new-tab --title "backend" -d "E:\RishabhGuestHouseBooking\backend" powershell -NoExit -Command "npm run dev" ; ^
new-tab --title "sa_backend" -d "E:\RishabhGuestHouseBooking\sa_backend" powershell -NoExit -Command "npm run dev" ; ^
new-tab --title "sa_frontend" -d "E:\RishabhGuestHouseBooking\sa_frontend" powershell -NoExit -Command "npm run dev"