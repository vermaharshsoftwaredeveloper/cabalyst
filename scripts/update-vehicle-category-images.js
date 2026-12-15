import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function updateVehicleCategoryImages() {
    const imageUrl = "https://storage.googleapis.com/qubcab--live.firebasestorage.app/merchants/d1d56f3a-2d89-4c81-8867-71780ecbf921/bdbae508-3c3e-466f-85a1-cfc708d211f6/MERCHANT_OWNER-image-1789449089469-car.jpeg";
    const iconUrl = "https://storage.googleapis.com/qubcab--live.firebasestorage.app/merchants/d1d56f3a-2d89-4c81-8867-71780ecbf921/bdbae508-3c3e-466f-85a1-cfc708d211f6/MERCHANT_OWNER-image-1789449249706-caricon.png";

    try {
        const result = await prisma.vehicleCategoryMaster.updateMany({
            data: {
                vehicleImage: imageUrl,
                vehicleIcon: iconUrl
            }
        });

        console.log(`SUCCESS: Updated ${result.count} vehicle categories in VehicleCategoryMaster table.`);
        
        const updatedRecords = await prisma.vehicleCategoryMaster.findMany({
            select: {
                id: true,
                name: true,
                vehicleImage: true,
                vehicleIcon: true
            }
        });
        
        console.log("UPDATED RECORDS SUMMARY:");
        console.log(JSON.stringify(updatedRecords, null, 2));
    } catch (error) {
        console.error("ERROR updating vehicle categories:", error);
    } finally {
        await prisma.$disconnect();
    }
}

updateVehicleCategoryImages();
