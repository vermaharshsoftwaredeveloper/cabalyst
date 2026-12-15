

export const generateReferralCodeFormatter = (name) => {
    const namePart = name.substring(0, 4).toUpperCase();
    const randomPart = Math.floor(100 + Math.random() * 900).toString();
    return `${namePart}${randomPart}`;
};

export const generateRideOtpFormatter = () => {
    return Math.floor(1000 + Math.random() * 9000).toString();
};

export const createPassengerProfileFormatter = ({
    userId,
    firstName,
    lastName,
    gender,
    profilePic,
    cityId,
    rideOtp,
    referralCode,
}) => ({
    user: { connect: { uid: userId } },
    firstName,
    lastName: lastName || null,
    profilePic: profilePic || null,
    gender: gender || null,
    rideOtp,
    referralCode,
    status: 'ACTIVE',
    onboardingStatus: false,
    ...(cityId && {
        city: { connect: { id: cityId } },
    }),
});

export const userOnboardingStatusUpdateFormatter = () => ({
    onboardingStatus: true,
});

export const userEmailUpdateFormatter = (email) => ({
    email,
});

export const passengerProfileIncludeFormatter = () => ({
    user: {
        select: {
            email: true,
            phoneNo: true,
        },
    },
    city: true,
});

export const updateUserProfileFormatter = ({ email, fullName, profilePic }) => ({
    ...(email && { email }),
    ...(fullName && { fullName }),
    ...(profilePic && { profileImage: profilePic }),
});

export const updatePassengerProfileFormatter = ({ firstName, lastName, profilePic, gender, dateOfBirth, cityId }) => ({
    ...(firstName && { firstName }),
    ...(lastName && { lastName }),
    ...(profilePic && { profilePic }),
    ...(gender && { gender }),
    ...(dateOfBirth && { dateOfBirth: new Date(dateOfBirth) }),
    ...(cityId && {
        city: { connect: { id: cityId } },
    }),
});