package com.example.scenic.service;

import com.example.scenic.dto.AdminReservationItem;
import com.example.scenic.dto.CapacityDto;
import com.example.scenic.dto.ReservationCreateRequest;
import com.example.scenic.dto.ReservationReviewRequest;
import com.example.scenic.dto.TouristReservationItem;
import com.example.scenic.entity.Reservation;
import com.example.scenic.entity.TimeSlot;
import com.example.scenic.entity.User;
import com.example.scenic.entity.enums.ReservationStatus;
import com.example.scenic.repository.ReservationRepository;
import com.example.scenic.repository.TimeSlotRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class ReservationService {

    private final ReservationRepository reservationRepository;
    private final TimeSlotRepository timeSlotRepository;
    private final ConfigService configService;

    private static final List<ReservationStatus> EFFECTIVE_STATUSES = List.of(
            ReservationStatus.PENDING,
            ReservationStatus.APPROVED
    );

    @Transactional
    public Reservation create(User user, ReservationCreateRequest request) {
        LocalDate today = LocalDate.now();
        if (request.getVisitDate().isBefore(today)) {
            throw new IllegalArgumentException("预约日期不能早于今天");
        }

        TimeSlot slot = timeSlotRepository.findById(request.getSlotId())
                .orElseThrow(() -> new IllegalArgumentException("时段不存在"));

        if (!Boolean.TRUE.equals(slot.getEnabled())) {
            throw new IllegalArgumentException("该时段暂不可预约");
        }

        int dailyMax = configService.getDailyMaxVisitors();
        int dayUsed = reservationRepository.sumTicketByDateAndStatus(request.getVisitDate(), EFFECTIVE_STATUSES);
        if (dayUsed + request.getTicketCount() > dailyMax) {
            throw new IllegalArgumentException("当日预约人数已达上限");
        }

        int slotUsed = reservationRepository.sumTicketByDateAndSlotAndStatus(request.getVisitDate(), slot.getId(), EFFECTIVE_STATUSES);
        if (slotUsed + request.getTicketCount() > slot.getMaxVisitors()) {
            throw new IllegalArgumentException("该时段预约人数已达上限");
        }

        Reservation reservation = new Reservation();
        reservation.setUser(user);
        reservation.setTimeSlot(slot);
        reservation.setVisitDate(request.getVisitDate());
        reservation.setTicketCount(request.getTicketCount());
        reservation.setStatus(ReservationStatus.PENDING);
        reservation.setCreatedAt(LocalDateTime.now());
        reservation.setUpdatedAt(LocalDateTime.now());
        return reservationRepository.save(reservation);
    }

    public List<TouristReservationItem> listMineForTourist(Long userId) {
        return reservationRepository.findByUser_IdOrderByCreatedAtDesc(userId)
                .stream()
                .map(r -> new TouristReservationItem(
                        r.getId(),
                        r.getVisitDate(),
                        r.getTimeSlot().getSlotName(),
                        r.getTimeSlot().getStartTime(),
                        r.getTimeSlot().getEndTime(),
                        r.getTicketCount(),
                        r.getStatus(),
                        r.getReviewRemark(),
                        r.getCreatedAt()
                ))
                .toList();
    }

    @Transactional
    public void cancel(Long reservationId, Long userId) {
        Reservation reservation = reservationRepository.findById(reservationId)
                .orElseThrow(() -> new IllegalArgumentException("预约记录不存在"));

        if (!reservation.getUser().getId().equals(userId)) {
            throw new IllegalStateException("只能取消自己的预约");
        }
        if (reservation.getStatus() == ReservationStatus.CANCELED) {
            throw new IllegalArgumentException("该预约已取消");
        }
        if (reservation.getStatus() == ReservationStatus.REJECTED) {
            throw new IllegalArgumentException("审核驳回的预约无需取消");
        }

        reservation.setStatus(ReservationStatus.CANCELED);
        reservation.setUpdatedAt(LocalDateTime.now());
        reservationRepository.save(reservation);
    }

    public List<AdminReservationItem> listAllForAdmin() {
        return reservationRepository.findByOrderByCreatedAtDesc()
                .stream()
                .map(r -> new AdminReservationItem(
                        r.getId(),
                        r.getUser().getRealName(),
                        r.getUser().getPhone(),
                        r.getVisitDate(),
                        r.getTimeSlot().getSlotName(),
                        r.getTimeSlot().getStartTime(),
                        r.getTimeSlot().getEndTime(),
                        r.getTicketCount(),
                        r.getStatus(),
                        r.getReviewRemark(),
                        r.getCreatedAt()
                ))
                .toList();
    }

    @Transactional
    public Reservation review(Long reservationId, ReservationReviewRequest request) {
        Reservation reservation = reservationRepository.findById(reservationId)
                .orElseThrow(() -> new IllegalArgumentException("预约记录不存在"));

        if (reservation.getStatus() == ReservationStatus.CANCELED) {
            throw new IllegalArgumentException("预约已取消，无法审核");
        }
        if (reservation.getStatus() == ReservationStatus.APPROVED && request.getApproved()) {
            throw new IllegalArgumentException("该预约已审核通过");
        }

        reservation.setStatus(request.getApproved() ? ReservationStatus.APPROVED : ReservationStatus.REJECTED);
        reservation.setReviewRemark(request.getRemark());
        reservation.setUpdatedAt(LocalDateTime.now());
        return reservationRepository.save(reservation);
    }

    public Map<String, Object> statistics() {
        long total = reservationRepository.count();
        long approvedCount = reservationRepository.countByStatus(ReservationStatus.APPROVED);
        long pendingCount = reservationRepository.countByStatus(ReservationStatus.PENDING);
        long rejectedCount = reservationRepository.countByStatus(ReservationStatus.REJECTED);
        long canceledCount = reservationRepository.countByStatus(ReservationStatus.CANCELED);

        int approvedTickets = reservationRepository.sumTicketByStatus(ReservationStatus.APPROVED);
        int pendingTickets = reservationRepository.sumTicketByStatus(ReservationStatus.PENDING);

        return Map.of(
                "totalReservations", total,
                "approvedCount", approvedCount,
                "pendingCount", pendingCount,
                "rejectedCount", rejectedCount,
                "canceledCount", canceledCount,
                "approvedTickets", approvedTickets,
                "pendingTickets", pendingTickets
        );
    }

    public CapacityDto capacityByDate(LocalDate visitDate, List<TimeSlot> enabledSlots) {
        int dailyMax = configService.getDailyMaxVisitors();
        int dailyUsed = reservationRepository.sumTicketByDateAndStatus(visitDate, EFFECTIVE_STATUSES);
        int dailyRemain = Math.max(dailyMax - dailyUsed, 0);

        List<CapacityDto.SlotCapacityItem> slots = enabledSlots.stream()
                .map(slot -> {
                    int used = reservationRepository.sumTicketByDateAndSlotAndStatus(visitDate, slot.getId(), EFFECTIVE_STATUSES);
                    int remain = Math.max(slot.getMaxVisitors() - used, 0);
                    return new CapacityDto.SlotCapacityItem(
                            slot.getId(),
                            slot.getSlotName(),
                            slot.getStartTime(),
                            slot.getEndTime(),
                            slot.getMaxVisitors(),
                            used,
                            remain
                    );
                })
                .toList();

        return new CapacityDto(visitDate, dailyMax, dailyUsed, dailyRemain, slots);
    }
}
