export const driverCancellationReasons = [
    {
        code: "passenger_not_reachable",
        label: "Passenger not reachable",
    },
    {
        code: "passenger_requested_cancel",
        label: "Passenger requested cancel",
    },
    {
        code: "unable_to_locate_passenger",
        label: "Unable to locate passenger",
    },
    {
        code: "wrong_pickup_location",
        label: "Wrong pickup location",
    },
    {
        code: "vehicle_issue",
        label: "Vehicle issue",
    },
    {
        code: "traffic_or_delay",
        label: "Traffic or delay",
    },
    {
        code: "unsafe_situation",
        label: "Unsafe situation",
    },
    {
        code: "emergency",
        label: "Emergency",
    },
    {
        code: "other",
        label: "Other",
    },
];

export const DRIVER_CANCELLATION_REASONS = driverCancellationReasons;

export default driverCancellationReasons;
