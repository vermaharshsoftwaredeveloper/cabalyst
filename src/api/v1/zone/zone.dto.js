export class CreateZoneDTO {
    constructor(data) {
        this.cityId = data.cityId || data.query?.cityId;
        this.name = data.name;
        this.basePrice = data.basePrice || 0;
        this.surgeMultiplier = data.surgeMultiplier || 1.0;
        this.coordinates = data.coordinates;
    }
}
