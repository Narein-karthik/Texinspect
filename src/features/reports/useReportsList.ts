import { reportError } from '../../utils/errorMonitoring';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../store';
import { useTabState } from '../../hooks/useTabState';
import { usePanel } from '../../hooks/usePanel';
import { Inspection } from '../../types';

export function useReportsList() {
  const navigate = useNavigate();

  const inspections = useStore((state) => state.inspections);
  const currentUser = useStore((state) => state.currentUser);
  const deleteInspection = useStore((state) => state.deleteInspection);
  const [searchTerm, setSearchTerm] = useTabState('reports:searchTerm', '');
  const [selectedInspector, setSelectedInspector] = useTabState('reports:selectedInspector', '');
  const [selectedCustomer, setSelectedCustomer] = useTabState('reports:selectedCustomer', '');
  const [startDate, setStartDate] = useTabState('reports:startDate', '');
  const [endDate, setEndDate] = useTabState('reports:endDate', '');
  const { panel, openPanel, closePanel } = usePanel();
  const reportToDelete = currentUser?.role === 'ADMIN' && panel?.startsWith('delete:')
    ? inspections.find(item => panel === `delete:${item.id}`) : null;
  const setReportToDelete = (report: Inspection | null) => {
    if (report) openPanel(`delete:${report.id}`);
    else closePanel();
  };
  const [isDeleting, setIsDeleting] = useState(false);

  const inspectors = useMemo(
    () => Array.from(new Set(inspections.map((inspection) => inspection.inspectorName).filter(Boolean))).sort(),
    [inspections]
  );

  const customers = useMemo(
    () => Array.from(new Set(inspections.map((inspection) => inspection.customerName).filter(Boolean))).sort(),
    [inspections]
  );

  const filteredInspections = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return inspections.filter((inspection) => {
      const inspectionDate = inspection.inspectionDate.slice(0, 10);
      const searchableValues = [
        inspection.customerName,
        inspection.inspectorName,
        inspection.styleRef,
        inspection.orderNumber,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return (
        (!normalizedSearch || searchableValues.includes(normalizedSearch)) &&
        (!selectedInspector || inspection.inspectorName === selectedInspector) &&
        (!selectedCustomer || inspection.customerName === selectedCustomer) &&
        (!startDate || inspectionDate >= startDate) &&
        (!endDate || inspectionDate <= endDate)
      );
    });
  }, [endDate, inspections, searchTerm, selectedCustomer, selectedInspector, startDate]);

  const hasActiveFilters = Boolean(searchTerm || selectedInspector || selectedCustomer || startDate || endDate);

  const clearFilters = () => {
    setSearchTerm('');
    setSelectedInspector('');
    setSelectedCustomer('');
    setStartDate('');
    setEndDate('');
  };

  const confirmDelete = async () => {
    if (!reportToDelete) return;

    setIsDeleting(true);

    try {
      await deleteInspection(reportToDelete.id);
      setReportToDelete(null);
    } catch (error) {
      reportError('inspection.delete', error);
      alert(error instanceof Error ? error.message : 'Unable to delete this report. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  return {
    navigate,
    inspections,
    currentUser,
    searchTerm,
    setSearchTerm,
    selectedInspector,
    setSelectedInspector,
    selectedCustomer,
    setSelectedCustomer,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    reportToDelete,
    setReportToDelete,
    isDeleting,
    inspectors,
    customers,
    filteredInspections,
    hasActiveFilters,
    clearFilters,
    confirmDelete
  };
}
