import dayjs from 'dayjs';

export const SURVEY = {
    url: 'https://docs.google.com/forms/d/1CknDY6JZoa7W7NvRBmiS2TSJVMRu3jt1rV4cWSKyl8U/viewform',
    lastDay: '2027-01-15'
};

export const surveyVisible = (dismissed: number | undefined, now: Date = new Date()): boolean =>
    !dismissed && dayjs(now).format('YYYY-MM-DD') <= SURVEY.lastDay;
